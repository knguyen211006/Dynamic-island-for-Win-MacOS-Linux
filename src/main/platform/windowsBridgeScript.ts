/**
 * Persistent Windows PowerShell + inline C# native bridge script:
 * - WASAPI Core Audio (master volume, speaker mute, mic mute, audio output listing & switching)
 * - WinRT SMTC (now-playing media track, playback controls, album artwork)
 * - Win32 WindowProbe (fullscreen detection & WS_POPUP / DWM chrome sanitization)
 * - WMI battery & monitor brightness + network interface throughput counters
 */
export const POWERSHELL_BRIDGE_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8NoBom
[Console]::OutputEncoding = $utf8NoBom

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace AxiomNative {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumerator {}

    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    internal class PolicyConfigClient {}

    [StructLayout(LayoutKind.Sequential)]
    internal struct PROPERTYKEY {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit)]
    internal struct PROPVARIANT {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pwszVal;
    }

    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropertyStore {
        int GetCount(out uint cProps);
        int GetAt(uint iProp, out PROPERTYKEY pkey);
        [PreserveSig]
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
    }

    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection {
        [PreserveSig]
        int GetCount(out uint pcDevices);
        [PreserveSig]
        int Item(uint nDevice, out IMMDevice ppDevice);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator {
        [PreserveSig]
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
        [PreserveSig]
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice {
        [PreserveSig]
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        [PreserveSig]
        int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
        [PreserveSig]
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out int pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        int GetMute(out bool pbMute);
    }

    [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfig {
        int GetMixFormat(string pszDeviceName, IntPtr ppFormat);
        int GetDeviceFormat(string pszDeviceName, int bDefault, IntPtr ppFormat);
        int ResetDeviceFormat(string pszDeviceName);
        int SetDeviceFormat(string pszDeviceName, IntPtr pEndpointFormat, IntPtr MixFormat);
        int GetProcessingPeriod(string pszDeviceName, int bDefault, IntPtr pmftDefaultPeriod, IntPtr pmftMinimumPeriod);
        int SetProcessingPeriod(string pszDeviceName, IntPtr pmftPeriod);
        int GetShareMode(string pszDeviceName, IntPtr pMode);
        int SetShareMode(string pszDeviceName, IntPtr mode);
        int GetPropertyValue(string pszDeviceName, ref PROPERTYKEY key, IntPtr pv);
        int SetPropertyValue(string pszDeviceName, ref PROPERTYKEY key, IntPtr pv);
        [PreserveSig]
        int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string wszDeviceId, int eRole);
    }

    public class AudioDeviceDto {
        public string id { get; set; }
        public string name { get; set; }
        public bool isDefault { get; set; }
    }

    public static class AudioBridge {
        [DllImport("ole32.dll")]
        private static extern int PropVariantClear(ref PROPVARIANT pvar);

        private static IAudioEndpointVolume GetEndpoint(int dataFlow) {
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
            IMMDevice device;
            int hr = enumerator.GetDefaultAudioEndpoint(dataFlow, 1, out device);
            if (hr != 0 || device == null) return null;
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object obj;
            hr = device.Activate(ref iid, 23, IntPtr.Zero, out obj);
            if (hr != 0 || obj == null) return null;
            return (IAudioEndpointVolume)obj;
        }

        public static int GetVolumePercent() {
            var ep = GetEndpoint(0);
            if (ep == null) return -1;
            float scalar;
            ep.GetMasterVolumeLevelScalar(out scalar);
            return (int)Math.Round(scalar * 100.0f);
        }

        public static bool GetSpeakerMuted() {
            var ep = GetEndpoint(0);
            if (ep == null) return false;
            bool muted;
            ep.GetMute(out muted);
            return muted;
        }

        public static int SetVolumePercent(int percent) {
            var ep = GetEndpoint(0);
            if (ep == null) return -1;
            int clamped = Math.Max(0, Math.Min(100, percent));
            Guid ctx = Guid.Empty;
            ep.SetMasterVolumeLevelScalar(clamped / 100.0f, ref ctx);
            if (clamped > 0) ep.SetMute(false, ref ctx);
            return clamped;
        }

        public static bool ToggleSpeakerMute() {
            var ep = GetEndpoint(0);
            if (ep == null) return false;
            bool muted;
            ep.GetMute(out muted);
            Guid ctx = Guid.Empty;
            ep.SetMute(!muted, ref ctx);
            return !muted;
        }

        public static int GetMicMutedState() {
            var ep = GetEndpoint(1);
            if (ep == null) return -1;
            bool muted;
            ep.GetMute(out muted);
            return muted ? 1 : 0;
        }

        public static int ToggleMicMute() {
            var ep = GetEndpoint(1);
            if (ep == null) return -1;
            bool muted;
            ep.GetMute(out muted);
            Guid ctx = Guid.Empty;
            ep.SetMute(!muted, ref ctx);
            return (!muted) ? 1 : 0;
        }

        public static AudioDeviceDto[] ListOutputs() {
            var list = new List<AudioDeviceDto>();
            try {
                var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
                string defaultId = "";
                IMMDevice defDev;
                if (enumerator.GetDefaultAudioEndpoint(0, 1, out defDev) == 0 && defDev != null) {
                    defDev.GetId(out defaultId);
                }

                IMMDeviceCollection col;
                if (enumerator.EnumAudioEndpoints(0, 1, out col) != 0 || col == null) return list.ToArray();
                uint count;
                col.GetCount(out count);
                var pkey = new PROPERTYKEY {
                    fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"),
                    pid = 14
                };

                for (uint i = 0; i < count; i++) {
                    IMMDevice dev;
                    if (col.Item(i, out dev) != 0 || dev == null) continue;
                    string id;
                    dev.GetId(out id);
                    string name = "Audio Output " + (i + 1);
                    IPropertyStore store;
                    if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
                        PROPVARIANT pv;
                        if (store.GetValue(ref pkey, out pv) == 0) {
                            if (pv.vt == 31 && pv.pwszVal != IntPtr.Zero) {
                                name = Marshal.PtrToStringUni(pv.pwszVal) ?? name;
                            }
                            PropVariantClear(ref pv);
                        }
                    }
                    list.Add(new AudioDeviceDto {
                        id = id,
                        name = name,
                        isDefault = string.Equals(id, defaultId, StringComparison.OrdinalIgnoreCase)
                    });
                }
            } catch {}
            return list.ToArray();
        }

        public static bool SetDefaultOutput(string deviceId) {
            try {
                var cfg = (IPolicyConfig)(new PolicyConfigClient());
                cfg.SetDefaultEndpoint(deviceId, 0);
                cfg.SetDefaultEndpoint(deviceId, 1);
                cfg.SetDefaultEndpoint(deviceId, 2);
                return true;
            } catch {
                return false;
            }
        }
    }

    public static class WindowProbe {
        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
        }

        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
        [DllImport("user32.dll")] private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

        private static long GetWinLong(IntPtr hwnd, int idx) {
            return IntPtr.Size == 8 ? GetWindowLongPtr64(hwnd, idx).ToInt64() : (long)GetWindowLong32(hwnd, idx);
        }

        private static void SetWinLong(IntPtr hwnd, int idx, long val) {
            if (IntPtr.Size == 8) SetWindowLongPtr64(hwnd, idx, new IntPtr(val));
            else SetWindowLong32(hwnd, idx, unchecked((int)val));
        }

        public static string[] StripOverlayChrome(long hwndVal) {
            IntPtr hwnd = new IntPtr(hwndVal);
            if (hwnd == IntPtr.Zero) return new string[] { "0", "0" };

            const int GWL_STYLE = -16;
            const int GWL_EXSTYLE = -20;
            const long WS_CAPTION = 0x00C00000L;
            const long WS_THICKFRAME = 0x00040000L;
            const long WS_BORDER = 0x00800000L;
            const long WS_DLGFRAME = 0x00400000L;
            const long WS_SYSMENU = 0x00080000L;
            const long WS_MINIMIZEBOX = 0x00020000L;
            const long WS_MAXIMIZEBOX = 0x00010000L;
            const long WS_POPUP = 0x80000000L;

            const long WS_EX_TOOLWINDOW = 0x00000080L;
            const long WS_EX_APPWINDOW = 0x00040000L;
            const long WS_EX_WINDOWEDGE = 0x00000100L;
            const long WS_EX_CLIENTEDGE = 0x00000200L;
            const long WS_EX_DLGMODALFRAME = 0x00000001L;

            const uint SWP_NOSIZE = 0x0001;
            const uint SWP_NOMOVE = 0x0002;
            const uint SWP_NOZORDER = 0x0004;
            const uint SWP_NOACTIVATE = 0x0010;
            const uint SWP_FRAMECHANGED = 0x0020;

            long beforeStyle = GetWinLong(hwnd, GWL_STYLE);
            long stripMask = WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_DLGFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;
            long afterStyle = (beforeStyle & ~stripMask) | WS_POPUP;

            long beforeEx = GetWinLong(hwnd, GWL_EXSTYLE);
            long stripEx = WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_DLGMODALFRAME;
            long afterEx = (beforeEx & ~stripEx) | WS_EX_TOOLWINDOW;

            bool changed = (afterStyle != beforeStyle) || (afterEx != beforeEx);
            if (afterStyle != beforeStyle) SetWinLong(hwnd, GWL_STYLE, afterStyle);
            if (afterEx != beforeEx) SetWinLong(hwnd, GWL_EXSTYLE, afterEx);

            try {
                int ncDisable = 1; // DWMNCRP_DISABLED
                DwmSetWindowAttribute(hwnd, 2, ref ncDisable, 4);
                int noRound = 1; // DWMWCP_DONOTROUND
                DwmSetWindowAttribute(hwnd, 33, ref noRound, 4);
                int noBorder = unchecked((int)0xFFFFFFFE); // DWMWA_COLOR_NONE
                DwmSetWindowAttribute(hwnd, 34, ref noBorder, 4);
            } catch {}

            if (changed) {
                SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            }

            long verified = GetWinLong(hwnd, GWL_STYLE);
            return new string[] { "0x" + (beforeStyle & 0xFFFFFFFFL).ToString("X8"), "0x" + (verified & 0xFFFFFFFFL).ToString("X8") };
        }

        public static bool IsForegroundFullscreen(uint ignorePid) {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return false;

            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (ignorePid != 0 && pid == ignorePid) return false;

            var sb = new StringBuilder(128);
            GetClassName(hwnd, sb, sb.Capacity);
            string cls = sb.ToString();
            if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") {
                return false;
            }

            RECT wr;
            if (!GetWindowRect(hwnd, out wr)) return false;

            IntPtr mon = MonitorFromWindow(hwnd, 2);
            if (mon == IntPtr.Zero) return false;
            var mi = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
            if (!GetMonitorInfo(mon, ref mi)) return false;

            int mw = mi.rcMonitor.Right - mi.rcMonitor.Left;
            int mh = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
            int ww = wr.Right - wr.Left;
            int wh = wr.Bottom - wr.Top;

            return ww >= mw - 2 && wh >= mh - 2 && wr.Left <= mi.rcMonitor.Left + 2 && wr.Top <= mi.rcMonitor.Top + 2;
        }
    }
}
"@ -Language CSharp

$script:SmtcReady = $false
$script:LastThumbKey = ''
$script:LastThumbDataUrl = ''
$script:PrevNetRx = [int64]0
$script:PrevNetTx = [int64]0
$script:PrevNetTs = [DateTime]::UtcNow

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
    $null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]
    $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1')
    })[0]
    $script:SmtcReady = $true
} catch {
    $script:SmtcReady = $false
}

function Invoke-WinRTAwait($op, $resultType) {
    $task = $script:AsTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
    if ($task.Wait(2500)) {
        return $task.Result
    }
    return $null
}

function Get-CurrentMediaSession() {
    if (-not $script:SmtcReady) { return $null }
    $mgrOp = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
    $mgr = Invoke-WinRTAwait $mgrOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    if ($null -eq $mgr) { return $null }
    return $mgr.GetCurrentSession()
}

function Read-ThumbnailDataUrl($thumbRef) {
    if ($null -eq $thumbRef) { return '' }
    try {
        $stream = Invoke-WinRTAwait ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream) { return '' }
        $size = [uint32][Math]::Min($stream.Size, 524288)
        if ($size -eq 0) {
            $stream.Dispose()
            return ''
        }
        $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
        $loaded = Invoke-WinRTAwait ($reader.LoadAsync($size)) ([uint32])
        $bytes = New-Object byte[] $loaded
        $reader.ReadBytes($bytes)
        $contentType = if ($stream.ContentType) { [string]$stream.ContentType } else { 'image/png' }
        $reader.Dispose()
        $stream.Dispose()
        return ('data:' + $contentType + ';base64,' + [Convert]::ToBase64String($bytes))
    } catch {
        return ''
    }
}

function Sample-NetCounters() {
    $rx = [int64]0
    $tx = [int64]0
    foreach ($ni in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($ni.OperationalStatus -eq 'Up' -and $ni.NetworkInterfaceType -ne 'Loopback') {
            try {
                $stats = $ni.GetIPStatistics()
                $rx += $stats.BytesReceived
                $tx += $stats.BytesSent
            } catch {}
        }
    }
    return @{ rx = $rx; tx = $tx }
}

$initNet = Sample-NetCounters
$script:PrevNetRx = $initNet.rx
$script:PrevNetTx = $initNet.tx
$script:PrevNetTs = [DateTime]::UtcNow

function Handle-Command($req) {
    $cmd = $req.cmd
    switch ($cmd) {
        'media_get' {
            $session = Get-CurrentMediaSession
            if ($null -eq $session) {
                $script:LastThumbKey = ''
                $script:LastThumbDataUrl = ''
                return @{ state = 'unavailable'; title = ''; artist = ''; album = ''; sourceApp = ''; artworkUrl = '' }
            }
            $propsOp = $session.TryGetMediaPropertiesAsync()
            $props = Invoke-WinRTAwait $propsOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $playback = $session.GetPlaybackInfo()
            $statusCode = if ($playback) { $playback.PlaybackStatus.ToString() } else { 'Closed' }
            $mapped = switch ($statusCode) {
                'Playing' { 'playing' }
                'Paused' { 'paused' }
                'Stopped' { 'stopped' }
                default { 'paused' }
            }
            $appId = ''
            try { $appId = [string]$session.SourceAppUserModelId } catch {}
            $title = if ($props -and $props.Title) { [string]$props.Title } else { '' }
            $artist = if ($props -and $props.Artist) { [string]$props.Artist } else { '' }
            $album = if ($props -and $props.AlbumTitle) { [string]$props.AlbumTitle } else { '' }

            $thumbKey = $title + '|' + $artist + '|' + $appId
            if ($thumbKey -ne $script:LastThumbKey) {
                $script:LastThumbKey = $thumbKey
                $script:LastThumbDataUrl = if ($props -and $props.Thumbnail) { Read-ThumbnailDataUrl $props.Thumbnail } else { '' }
            }

            return @{
                state = $mapped
                title = $title
                artist = $artist
                album = $album
                sourceApp = $appId
                artworkUrl = $script:LastThumbDataUrl
            }
        }
        'media_cmd' {
            $session = Get-CurrentMediaSession
            if ($null -eq $session) { return @{ ok = $false } }
            $action = [string]$req.arg
            $op = switch ($action) {
                'play-pause' { $session.TryTogglePlayPauseAsync() }
                'next' { $session.TrySkipNextAsync() }
                'previous' { $session.TrySkipPreviousAsync() }
                default { $null }
            }
            if ($null -eq $op) { return @{ ok = $false } }
            $res = Invoke-WinRTAwait $op ([bool])
            return @{ ok = [bool]$res }
        }
        'battery_get' {
            $bat = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($null -eq $bat) {
                return @{ hasBattery = $false; percent = 100; charging = $true }
            }
            $charging = ($bat.BatteryStatus -eq 2) -or ($bat.BatteryStatus -ge 6 -and $bat.BatteryStatus -le 9)
            return @{
                hasBattery = $true
                percent = [int]$bat.EstimatedChargeRemaining
                charging = [bool]$charging
            }
        }
        'volume_get' {
            $pct = [AxiomNative.AudioBridge]::GetVolumePercent()
            $muted = [AxiomNative.AudioBridge]::GetSpeakerMuted()
            return @{
                percent = if ($pct -ge 0) { $pct } else { $null }
                muted = [bool]$muted
            }
        }
        'volume_set' {
            $target = [int]$req.arg
            $pct = [AxiomNative.AudioBridge]::SetVolumePercent($target)
            $muted = [AxiomNative.AudioBridge]::GetSpeakerMuted()
            return @{
                percent = if ($pct -ge 0) { $pct } else { $null }
                muted = [bool]$muted
            }
        }
        'volume_toggle_mute' {
            $muted = [AxiomNative.AudioBridge]::ToggleSpeakerMute()
            $pct = [AxiomNative.AudioBridge]::GetVolumePercent()
            return @{
                percent = if ($pct -ge 0) { $pct } else { $null }
                muted = [bool]$muted
            }
        }
        'mic_get' {
            $state = [AxiomNative.AudioBridge]::GetMicMutedState()
            return @{ muted = if ($state -ge 0) { [bool]($state -eq 1) } else { $null } }
        }
        'mic_toggle' {
            $state = [AxiomNative.AudioBridge]::ToggleMicMute()
            return @{ muted = if ($state -ge 0) { [bool]($state -eq 1) } else { $null } }
        }
        'audio_outputs_list' {
            $devs = [AxiomNative.AudioBridge]::ListOutputs()
            return @{ devices = @($devs) }
        }
        'audio_output_set' {
            $ok = [AxiomNative.AudioBridge]::SetDefaultOutput([string]$req.arg)
            $devs = [AxiomNative.AudioBridge]::ListOutputs()
            return @{ ok = [bool]$ok; devices = @($devs) }
        }
        'brightness_get' {
            $mon = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($null -eq $mon) {
                return @{ percent = $null }
            }
            return @{ percent = [int]$mon.CurrentBrightness }
        }
        'brightness_set' {
            $target = [Math]::Max(5, [Math]::Min(100, [int]$req.arg))
            $methods = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($null -eq $methods) {
                return @{ percent = $null }
            }
            Invoke-CimMethod -InputObject $methods -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = [byte]$target } | Out-Null
            return @{ percent = $target }
        }
        'net_get' {
            $now = [DateTime]::UtcNow
            $elapsed = [Math]::Max(0.2, ($now - $script:PrevNetTs).TotalSeconds)
            $cur = Sample-NetCounters
            $rxRate = [Math]::Max(0, [Math]::Round(($cur.rx - $script:PrevNetRx) / $elapsed))
            $txRate = [Math]::Max(0, [Math]::Round(($cur.tx - $script:PrevNetTx) / $elapsed))
            $script:PrevNetRx = $cur.rx
            $script:PrevNetTx = $cur.tx
            $script:PrevNetTs = $now
            return @{ rxBytesPerSec = $rxRate; txBytesPerSec = $txRate }
        }
        'fullscreen_check' {
            $ignorePid = [uint32](if ($req.arg) { [int]$req.arg } else { 0 })
            $fs = [AxiomNative.WindowProbe]::IsForegroundFullscreen($ignorePid)
            return @{ fullscreen = [bool]$fs }
        }
        'strip_chrome' {
            $hwndVal = [int64]$req.arg
            $pair = [AxiomNative.WindowProbe]::StripOverlayChrome($hwndVal)
            return @{ beforeStyle = [string]$pair[0]; afterStyle = [string]$pair[1] }
        }
        default {
            throw "Unknown command: $cmd"
        }
    }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
        $req = $line | ConvertFrom-Json
        $data = Handle-Command $req
        $resp = @{ id = $req.id; ok = $true; data = $data } | ConvertTo-Json -Compress -Depth 5
        [Console]::Out.WriteLine($resp)
        [Console]::Out.Flush()
    } catch {
        $errMsg = $_.Exception.Message
        $reqId = if ($req -and $req.id) { $req.id } else { 0 }
        $resp = @{ id = $reqId; ok = $false; error = $errMsg } | ConvertTo-Json -Compress
        [Console]::Out.WriteLine($resp)
        [Console]::Out.Flush()
    }
}
`;
