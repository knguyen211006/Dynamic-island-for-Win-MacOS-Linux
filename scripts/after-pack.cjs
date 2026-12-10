const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

/**
 * electron-builder afterPack hook:
 * Embeds assets/icon.ico and Axiom Island version metadata directly into the Windows
 * executable using pure-JS resedit (avoids winCodeSign symlink failures on non-admin Windows
 * while still ensuring Desktop/Start Menu shortcuts and Task Manager show the custom icon).
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const projectDir = context.packager.projectDir;
  const productFilename = context.packager.appInfo.productFilename;
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);
  const iconPath = path.join(projectDir, 'assets', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Skipping EXE icon patch — missing exe or icon:', { exePath, iconPath });
    return;
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8'));
  const versionParts = String(pkg.version || '1.1.0')
    .split(/[^\d]+/)
    .map((n) => Number.parseInt(n, 10) || 0);
  const [major = 1, minor = 1, patch = 0, build = 0] = versionParts;
  const versionStr = `${major}.${minor}.${patch}`;

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // 1. Replace Windows EXE icon group with all resolutions from assets/icon.ico
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const targetGroups =
    existingGroups.length > 0 ? existingGroups : [{ id: 1, lang: 1033 }];

  for (const group of targetGroups) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      group.id,
      group.lang,
      iconFile.icons.map((item) => item.data),
    );
  }

  // 2. Update Windows EXE VersionInfo (Properties / Task Manager / Shortcut tooltip)
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const langs = vi.getAllLanguagesForStringValues();
    const targetLang = langs[0] || { lang: 1033, codepage: 1200 };
    vi.setFileVersion(major, minor, patch, build, targetLang.lang);
    vi.setProductVersion(major, minor, patch, build, targetLang.lang);
    vi.setStringValues(targetLang, {
      CompanyName: 'Khoi Nguyen',
      FileDescription: 'Axiom Island — Cross-platform Dynamic Island',
      FileVersion: versionStr,
      InternalName: 'Axiom Island',
      LegalCopyright: 'Copyright (c) 2026 Khoi Nguyen',
      OriginalFilename: `${productFilename}.exe`,
      ProductName: 'Axiom Island',
      ProductVersion: versionStr,
    });
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const patchedBinary = Buffer.from(exe.generate());

  // Write to temp file first, then atomically replace exePath
  const tmpPath = `${exePath}.patched.tmp`;
  fs.writeFileSync(tmpPath, patchedBinary);
  fs.renameSync(tmpPath, exePath);

  console.log(
    `[afterPack] Embedded ${iconFile.icons.length} icon frames & v${versionStr} metadata into ${path.basename(exePath)}`,
  );
};
