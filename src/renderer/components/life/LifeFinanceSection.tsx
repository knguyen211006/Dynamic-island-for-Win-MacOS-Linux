import { CalendarDays, Check, Copy, Plus, QrCode, Receipt, Tag, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IslandBridgeApi } from '../../../preload';
import {
  buildVietQrPayload,
  calculateBillSplit,
  calculateStackedSale,
  compareUnitPrices,
  daysUntilBillingDay,
  parseQuickExpense,
  parseVndAmount,
  VIETNAM_BANKS,
} from '../../../shared/lifeUtils';
import type { LifeDataState } from '../../../shared/types';
import { useI18n } from '../../i18n/I18nContext';
import { fmtVnd } from '../../utils/formatters';

interface LifeFinanceSectionProps {
  bridge: IslandBridgeApi;
  life: LifeDataState;
  nowTick: Date;
  holdPopup: () => void;
  releasePopup: () => void;
  onPlayClick: () => void;
}

export function LifeFinanceSection({
  bridge,
  life,
  nowTick,
  holdPopup,
  releasePopup,
  onPlayClick,
}: LifeFinanceSectionProps) {
  const { t } = useI18n();
  const [finView, setFinView] = useState<'vietqr' | 'expense' | 'split' | 'sub' | 'sale'>('vietqr');
  const [vietAccountNo, setVietAccountNo] = useState(life.vietQr.accountNo);
  const [vietAccountName, setVietAccountName] = useState(life.vietQr.accountName);
  const [qrAmount, setQrAmount] = useState('150k');
  const [qrMemo, setQrMemo] = useState('Tien an trua');
  const [vietQrImg, setVietQrImg] = useState('');
  const [expenseInput, setExpenseInput] = useState('');
  const [budgetDraft, setBudgetDraft] = useState(() =>
    life.monthlyBudgetVnd >= 1_000_000
      ? `${+(life.monthlyBudgetVnd / 1_000_000).toFixed(2)}tr`
      : String(life.monthlyBudgetVnd),
  );
  const [editingBudget, setEditingBudget] = useState(false);

  const [billSub, setBillSub] = useState('320k');
  const [billShip, setBillShip] = useState('25k');
  const [billDisc, setBillDisc] = useState('40k');
  const [billPeople, setBillPeople] = useState('4');
  const [billCopied, setBillCopied] = useState(false);

  const [subName, setSubName] = useState('');
  const [subAmount, setSubAmount] = useState('');
  const [subDay, setSubDay] = useState('15');

  const [saleOrig, setSaleOrig] = useState('500k');
  const [salePct, setSalePct] = useState('35');
  const [saleVouch, setSaleVouch] = useState('15');
  const [saleCap, setSaleCap] = useState('50k');
  const [cmpPA, setCmpPA] = useState('48k');
  const [cmpQA, setCmpQA] = useState('1980');
  const [cmpPB, setCmpPB] = useState('32k');
  const [cmpQB, setCmpQB] = useState('1500');

  const focusedFieldRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestVietRef = useRef({
    bankBin: life.vietQr.bankBin,
    bankName: life.vietQr.bankName,
    accountNo: vietAccountNo,
    accountName: vietAccountName,
  });
  latestVietRef.current = {
    bankBin: life.vietQr.bankBin,
    bankName: life.vietQr.bankName,
    accountNo: vietAccountNo,
    accountName: vietAccountName,
  };

  useEffect(() => {
    if (focusedFieldRef.current !== 'vietAccountNo') setVietAccountNo(life.vietQr.accountNo);
  }, [life.vietQr.accountNo]);

  useEffect(() => {
    if (focusedFieldRef.current !== 'vietAccountName') setVietAccountName(life.vietQr.accountName);
  }, [life.vietQr.accountName]);

  const flushVietSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      void bridge.updateLife({ vietQr: { ...latestVietRef.current } });
    }
  }, [bridge]);

  const scheduleVietSave = useCallback(
    (nextNo: string, nextName: string) => {
      latestVietRef.current = { ...latestVietRef.current, accountNo: nextNo, accountName: nextName };
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void bridge.updateLife({ vietQr: { ...latestVietRef.current } });
      }, 360);
    },
    [bridge],
  );

  useEffect(() => () => flushVietSave(), [flushVietSave]);

  useEffect(() => {
    if (finView !== 'vietqr') return;
    if (!vietAccountNo.trim()) {
      setVietQrImg('');
      return;
    }
    let cancelled = false;
    const payload = buildVietQrPayload({
      bankBin: life.vietQr.bankBin,
      accountNo: vietAccountNo,
      amountVnd: parseVndAmount(qrAmount),
      memo: qrMemo,
    });
    if (!payload) {
      setVietQrImg('');
      return;
    }
    void bridge.generateQr(payload).then((img) => {
      if (!cancelled) setVietQrImg(img);
    });
    return () => {
      cancelled = true;
    };
  }, [finView, life.vietQr.bankBin, vietAccountNo, qrAmount, qrMemo, bridge]);

  const expenseStats = useMemo(() => {
    const startToday = new Date(nowTick.getFullYear(), nowTick.getMonth(), nowTick.getDate()).getTime();
    const startMonth = new Date(nowTick.getFullYear(), nowTick.getMonth(), 1).getTime();
    let todaySum = 0;
    let monthSum = 0;
    for (const e of life.expenses) {
      if (e.createdAt >= startToday) todaySum += e.amountVnd;
      if (e.createdAt >= startMonth) monthSum += e.amountVnd;
    }
    return { todaySum, monthSum };
  }, [life.expenses, nowTick]);

  const splitResult = useMemo(
    () =>
      calculateBillSplit({
        subtotal: parseVndAmount(billSub),
        shippingOrTip: parseVndAmount(billShip),
        discount: parseVndAmount(billDisc),
        people: Number.parseInt(billPeople, 10) || 1,
      }),
    [billSub, billShip, billDisc, billPeople],
  );

  const saleResult = useMemo(
    () =>
      calculateStackedSale({
        originalPrice: parseVndAmount(saleOrig),
        discountPercent: Number.parseFloat(salePct) || 0,
        voucherPercent: Number.parseFloat(saleVouch) || 0,
        voucherCap: parseVndAmount(saleCap),
      }),
    [saleOrig, salePct, saleVouch, saleCap],
  );

  const unitCompare = useMemo(
    () =>
      compareUnitPrices(
        parseVndAmount(cmpPA),
        Number.parseFloat(cmpQA) || 0,
        parseVndAmount(cmpPB),
        Number.parseFloat(cmpQB) || 0,
      ),
    [cmpPA, cmpQA, cmpPB, cmpQB],
  );

  const handleAddExpense = () => {
    const parsed = parseQuickExpense(expenseInput);
    if (!parsed) return;
    onPlayClick();
    void bridge.updateLife({
      expenses: [
        { id: crypto.randomUUID(), amountVnd: parsed.amountVnd, note: parsed.note, createdAt: Date.now() },
        ...life.expenses,
      ].slice(0, 80),
    });
    setExpenseInput('');
  };

  const handleSaveBudget = () => {
    const parsed = parseVndAmount(budgetDraft);
    if (parsed > 0) void bridge.updateLife({ monthlyBudgetVnd: parsed });
    setEditingBudget(false);
  };

  const handleAddSubscription = () => {
    if (!subName.trim()) return;
    onPlayClick();
    void bridge.updateLife({
      subscriptions: [
        ...life.subscriptions,
        {
          id: crypto.randomUUID(),
          name: subName.trim(),
          amountVnd: parseVndAmount(subAmount),
          billingDay: Math.min(31, Math.max(1, Number(subDay) || 1)),
        },
      ],
    });
    setSubName('');
    setSubAmount('');
  };

  return (
    <div className="subpanel-body">
      <div className="pill-subnav">
        {(
          [
            { id: 'vietqr', label: 'VietQR', icon: QrCode },
            { id: 'expense', label: t('Thu Chi 3s', '3s Expenses'), icon: Receipt },
            { id: 'split', label: t('Chia tiền', 'Split Bill'), icon: Users },
            { id: 'sub', label: t('Gói gia hạn', 'Subscriptions'), icon: CalendarDays },
            { id: 'sale', label: t('Tính giảm giá', 'Sale Calc'), icon: Tag },
          ] as const
        ).map((v) => {
          const Icon = v.icon;
          return (
            <button
              key={v.id}
              type="button"
              className={`mini-btn ${finView === v.id ? 'accent' : ''}`}
              onClick={() => {
                onPlayClick();
                setFinView(v.id);
              }}
            >
              <Icon size={10} /> {v.label}
            </button>
          );
        })}
      </div>

      {finView === 'vietqr' && (
        <div className="life-two-col">
          <div className="life-form-col">
            <select
              className="audio-out-select"
              value={life.vietQr.bankBin}
              onMouseDown={holdPopup}
              onFocus={holdPopup}
              onBlur={releasePopup}
              onChange={(e) => {
                releasePopup();
                const b = VIETNAM_BANKS.find((x) => x.bin === e.target.value);
                void bridge.updateLife({
                  vietQr: { ...latestVietRef.current, bankBin: e.target.value, bankName: b?.name ?? t('Ngân hàng', 'Bank') },
                });
              }}
            >
              {VIETNAM_BANKS.map((b) => (
                <option key={b.bin} value={b.bin}>
                  {b.name} ({b.bin})
                </option>
              ))}
            </select>
            <input
              type="text"
              data-vietqr-acc="1"
              value={vietAccountNo}
              spellCheck={false}
              autoComplete="off"
              onFocus={() => {
                focusedFieldRef.current = 'vietAccountNo';
              }}
              onBlur={() => {
                focusedFieldRef.current = null;
                flushVietSave();
              }}
              onChange={(e) => {
                const next = e.target.value;
                setVietAccountNo(next);
                scheduleVietSave(next, vietAccountName);
              }}
              placeholder={t('Số tài khoản ngân hàng...', 'Bank account number...')}
              className="compact-input"
            />
            <input
              type="text"
              data-vietqr-name="1"
              value={vietAccountName}
              spellCheck={false}
              autoComplete="off"
              onFocus={() => {
                focusedFieldRef.current = 'vietAccountName';
              }}
              onBlur={() => {
                focusedFieldRef.current = null;
                flushVietSave();
              }}
              onChange={(e) => {
                const next = e.target.value;
                setVietAccountName(next);
                scheduleVietSave(vietAccountNo, next);
              }}
              placeholder={t('Tên chủ tài khoản (tùy chọn)...', 'Account holder name (optional)...')}
              className="compact-input"
            />
            <div className="input-inline-group">
              <input
                type="text"
                value={qrAmount}
                spellCheck={false}
                onChange={(e) => setQrAmount(e.target.value)}
                placeholder={t('Số tiền (vd 150k, 1tr5)', 'Amount (e.g. 150k, 1.5m)')}
                className="compact-input"
              />
              <input
                type="text"
                value={qrMemo}
                spellCheck={false}
                onChange={(e) => setQrMemo(e.target.value)}
                placeholder={t('Nội dung chuyển khoản...', 'Transfer memo...')}
                className="compact-input"
              />
            </div>
          </div>
          <div className="qr-preview-box">
            {vietQrImg ? (
              <>
                <img src={vietQrImg} alt="VietQR" className="life-qr-img" />
                <span className="shelf-size">
                  {life.vietQr.bankName}
                  {parseVndAmount(qrAmount) > 0 ? ` • ${fmtVnd(parseVndAmount(qrAmount))}` : ''}
                </span>
                {vietAccountName.trim() && (
                  <span className="shelf-size">{vietAccountName.trim().toUpperCase()}</span>
                )}
              </>
            ) : (
              <span className="dev-empty">
                {t('Nhập Số tài khoản để tạo mã VietQR Napas ngay', 'Enter an account number to generate Napas VietQR')}
              </span>
            )}
          </div>
        </div>
      )}

      {finView === 'expense' && (
        <div className="subpanel-body">
          <div className="input-inline-group">
            <input
              type="text"
              value={expenseInput}
              spellCheck={false}
              onChange={(e) => setExpenseInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddExpense();
              }}
              placeholder={t(
                'Gõ nhanh rồi Enter: 45k cà phê, 1tr5 tiền nhà, 120.000 ăn trưa...',
                'Quick entry + Enter: 45k coffee, 1.5m rent, 120.000 lunch...',
              )}
              className="compact-input"
            />
            <button type="button" className="mini-btn accent" onClick={handleAddExpense}>
              <Plus size={11} /> {t('Ghi', 'Log')}
            </button>
          </div>
          <div className="telemetry-pills-row">
            <div className="stat-chip">
              {t('Hôm nay', 'Today')}: {fmtVnd(expenseStats.todaySum)}
            </div>
            <div className="stat-chip">
              {t('Tháng này', 'This month')}: {fmtVnd(expenseStats.monthSum)}
            </div>
            {editingBudget ? (
              <div className="input-inline-group">
                <input
                  type="text"
                  value={budgetDraft}
                  spellCheck={false}
                  autoFocus
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveBudget();
                    if (e.key === 'Escape') setEditingBudget(false);
                  }}
                  onBlur={handleSaveBudget}
                  placeholder={t('vd 5tr', 'e.g. 5m')}
                  className="compact-input"
                />
              </div>
            ) : (
              <button
                type="button"
                className="stat-chip"
                style={{ cursor: 'pointer' }}
                title={t('Nhấn để chỉnh hạn mức tháng', 'Click to edit monthly budget')}
                onClick={() => {
                  setBudgetDraft(
                    life.monthlyBudgetVnd >= 1_000_000
                      ? `${+(life.monthlyBudgetVnd / 1_000_000).toFixed(2)}tr`
                      : String(life.monthlyBudgetVnd),
                  );
                  setEditingBudget(true);
                }}
              >
                {t('Hạn mức', 'Budget')}:{' '}
                {Math.min(999, Math.round((expenseStats.monthSum / Math.max(1, life.monthlyBudgetVnd)) * 100))}% (
                {fmtVnd(life.monthlyBudgetVnd)})
              </button>
            )}
          </div>
          <div className="shelf-list">
            {life.expenses.length === 0 ? (
              <div className="dev-empty">
                {t('Chưa có khoản chi nào — gõ số tiền + ghi chú bên trên.', 'No expenses yet — type amount + note above.')}
              </div>
            ) : (
              life.expenses.slice(0, 12).map((ex) => (
                <div key={ex.id} className="dev-row">
                  <span className="port-badge">{fmtVnd(ex.amountVnd)}</span>
                  <span className="shelf-name" style={{ flex: 1 }}>
                    {ex.note}
                  </span>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Xóa khoản chi', 'Delete expense')}
                    onClick={() =>
                      void bridge.updateLife({ expenses: life.expenses.filter((x) => x.id !== ex.id) })
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {finView === 'split' && (
        <div className="life-card-stack">
          <div className="settings-grid">
            <label className="setting-card">
              <span className="setting-label">{t('Tổng hóa đơn (vd 320k)', 'Bill Subtotal (e.g. 320k)')}</span>
              <input type="text" value={billSub} spellCheck={false} onChange={(e) => setBillSub(e.target.value)} className="compact-input" />
            </label>
            <label className="setting-card">
              <span className="setting-label">{t('Phí giao / Phụ thu', 'Shipping / Tip')}</span>
              <input type="text" value={billShip} spellCheck={false} onChange={(e) => setBillShip(e.target.value)} className="compact-input" />
            </label>
            <label className="setting-card">
              <span className="setting-label">{t('Giảm giá / Mã ưu đãi', 'Discount / Voucher')}</span>
              <input type="text" value={billDisc} spellCheck={false} onChange={(e) => setBillDisc(e.target.value)} className="compact-input" />
            </label>
            <label className="setting-card">
              <span className="setting-label">{t('Số người chia', 'People')}</span>
              <input type="number" min={1} value={billPeople} onChange={(e) => setBillPeople(e.target.value)} className="compact-input" />
            </label>
          </div>
          <div className="webhook-bar">
            <span className="shelf-name">
              {t('Tổng', 'Total')}: <strong>{fmtVnd(splitResult.finalTotal)}</strong> •{' '}
              {t('Mỗi người', 'Per person')}:{' '}
              <strong className="accent-theme">{fmtVnd(splitResult.perPerson)}</strong>
            </span>
            <button
              type="button"
              className="mini-btn accent"
              onClick={async () => {
                onPlayClick();
                const msg = t(
                  `Hóa đơn nhóm tổng ${fmtVnd(splitResult.finalTotal)} chia ${billPeople} người → mỗi người ${fmtVnd(splitResult.perPerson)}${vietAccountNo.trim() ? ` (${life.vietQr.bankName} ${vietAccountNo.trim()})` : ''}`,
                  `Group bill total ${fmtVnd(splitResult.finalTotal)} split ${billPeople} ways → ${fmtVnd(splitResult.perPerson)} each${vietAccountNo.trim() ? ` (${life.vietQr.bankName} ${vietAccountNo.trim()})` : ''}`,
                );
                await bridge.copyToClipboard(msg);
                setBillCopied(true);
                window.setTimeout(() => setBillCopied(false), 1500);
              }}
            >
              {billCopied ? <Check size={11} /> : <Copy size={11} />}
              {billCopied ? t('Đã chép!', 'Copied!') : t('Chép tin chia tiền', 'Copy Split Summary')}
            </button>
          </div>
        </div>
      )}

      {finView === 'sub' && (
        <div className="subpanel-body">
          <div className="meet-add-row">
            <input
              type="text"
              value={subName}
              spellCheck={false}
              onChange={(e) => setSubName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSubscription();
              }}
              placeholder={t('Tên gói (Netflix, 4G, Wi-Fi...)', 'Plan name (Netflix, Internet...)')}
              className="compact-input"
            />
            <input
              type="number"
              min={1}
              max={31}
              value={subDay}
              onChange={(e) => setSubDay(e.target.value)}
              className="compact-input mins-in"
              title={t('Ngày gia hạn hằng tháng', 'Monthly billing day')}
            />
            <input
              type="text"
              value={subAmount}
              spellCheck={false}
              onChange={(e) => setSubAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSubscription();
              }}
              placeholder={t('Giá (vd 59k)', 'Price (e.g. 59k)')}
              className="compact-input"
            />
            <button
              type="button"
              className="icon-chip accent-chip"
              title={t('Thêm gói gia hạn', 'Add subscription')}
              onClick={handleAddSubscription}
            >
              <Plus size={11} />
            </button>
          </div>
          <div className="shelf-list">
            {life.subscriptions.map((s) => {
              const left = daysUntilBillingDay(s.billingDay, nowTick);
              return (
                <div key={s.id} className="dev-row">
                  <span className={`meet-badge ${left <= 3 ? 'accent-rose' : ''}`}>
                    {left === 0 ? t('HÔM NAY', 'TODAY') : t(`Còn ${left} ngày`, `${left}d left`)}
                  </span>
                  <span className="shelf-name" style={{ flex: 1 }}>
                    {s.name} ({t(`ngày ${s.billingDay}`, `day ${s.billingDay}`)})
                  </span>
                  <span className="port-badge">{fmtVnd(s.amountVnd)}</span>
                  <button
                    type="button"
                    className="icon-chip"
                    title={t('Xóa gói', 'Delete subscription')}
                    onClick={() =>
                      void bridge.updateLife({
                        subscriptions: life.subscriptions.filter((x) => x.id !== s.id),
                      })
                    }
                  >
                    <X size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {finView === 'sale' && (
        <div className="dev-split-grid">
          <div className="dev-col">
            <div className="dev-col-title">{t('Tính giảm giá chồng mã', 'Stacked Sale & Voucher')}</div>
            <div className="input-inline-group">
              <input value={saleOrig} spellCheck={false} onChange={(e) => setSaleOrig(e.target.value)} placeholder={t('Giá gốc', 'Original')} className="compact-input" />
              <input value={salePct} spellCheck={false} onChange={(e) => setSalePct(e.target.value)} placeholder={t('% giảm', 'Sale %')} className="compact-input mins-in" />
            </div>
            <div className="input-inline-group">
              <input value={saleVouch} spellCheck={false} onChange={(e) => setSaleVouch(e.target.value)} placeholder={t('% mã thêm', 'Voucher %')} className="compact-input" />
              <input value={saleCap} spellCheck={false} onChange={(e) => setSaleCap(e.target.value)} placeholder={t('Giảm tối đa', 'Max cap')} className="compact-input" />
            </div>
            <div className="stat-chip">
              {t('Giá cuối', 'Final')}: <strong className="accent-green">{fmtVnd(saleResult.finalPrice)}</strong> (-
              {saleResult.totalSavedPercent}%)
            </div>
          </div>
          <div className="dev-col">
            <div className="dev-col-title">{t('So sánh đơn giá (Giá / ml, g)', 'Unit Price Comparator (Price / ml, g)')}</div>
            <div className="input-inline-group">
              <input value={cmpPA} spellCheck={false} onChange={(e) => setCmpPA(e.target.value)} placeholder={t('Giá A', 'Price A')} className="compact-input" />
              <input value={cmpQA} spellCheck={false} onChange={(e) => setCmpQA(e.target.value)} placeholder={t('Lượng A', 'Qty A')} className="compact-input" />
            </div>
            <div className="input-inline-group">
              <input value={cmpPB} spellCheck={false} onChange={(e) => setCmpPB(e.target.value)} placeholder={t('Giá B', 'Price B')} className="compact-input" />
              <input value={cmpQB} spellCheck={false} onChange={(e) => setCmpQB(e.target.value)} placeholder={t('Lượng B', 'Qty B')} className="compact-input" />
            </div>
            <div className="stat-chip">
              {unitCompare.winner === 'TIE'
                ? t('Ngang giá nhau', 'Same unit price')
                : t(
                    `Món ${unitCompare.winner} rẻ hơn ${unitCompare.savingsPercent}%`,
                    `Item ${unitCompare.winner} is ${unitCompare.savingsPercent}% cheaper`,
                  )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
