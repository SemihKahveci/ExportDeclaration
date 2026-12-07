import type { BeyannameLineItem, BeyannameRecord } from '../../types';

function fv(fields: Record<string, string>, key: string): string {
  return String(fields[key] ?? '').trim();
}

interface ImportWritingPanelProps {
  record: BeyannameRecord;
  fieldValues: Record<string, string>;
  lineItems: BeyannameLineItem[];
  locked?: boolean;
  onFieldChange: (name: string, value: string) => void;
  onLineChange: (index: number, patch: Partial<BeyannameLineItem>) => void;
  onLineBlur: () => void;
}

function Field({
  label,
  value,
  onChange,
  locked,
  wide,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  locked?: boolean;
  wide?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1 min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-[11px] font-bold uppercase tracking-wide text-muted">{label}</span>
      <input
        type="text"
        value={value}
        disabled={locked}
        onChange={(e) => onChange(e.target.value)}
        className="h-[32px] w-full rounded-md border border-line-strong bg-surface px-2.5 text-[12.5px] text-text-strong focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/30 disabled:opacity-60"
      />
    </label>
  );
}

export default function ImportWritingPanel({
  record,
  fieldValues,
  lineItems,
  locked = false,
  onFieldChange,
  onLineChange,
  onLineBlur,
}: ImportWritingPanelProps) {
  return (
    <div className="flex flex-col gap-4 min-w-0">
      <div className="rounded-xl border border-line bg-surface-2 px-4 py-3">
        <div className="text-[13px] font-bold text-text-strong">İthalat yazım</div>
        <div className="text-[12px] text-muted mt-0.5">
          {record.ref} · {record.customer} · fatura + A.TR alanları · malzeme kodu → GTİP
        </div>
      </div>

      <section className="rounded-xl border border-line bg-surface p-4">
        <h3 className="text-[13px] font-bold text-text-strong mb-3">Taraflar</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            label="Satıcı / İhracatçı"
            value={fv(fieldValues, 'Gönderici / İhracatçı Ünvanı')}
            onChange={(v) => onFieldChange('Gönderici / İhracatçı Ünvanı', v)}
            locked={locked}
            wide
          />
          <Field
            label="Alıcı / İthalatçı"
            value={fv(fieldValues, 'Alıcı / İthalatçı Ünvanı')}
            onChange={(v) => onFieldChange('Alıcı / İthalatçı Ünvanı', v)}
            locked={locked}
            wide
          />
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4">
        <h3 className="text-[13px] font-bold text-text-strong mb-3">Fatura / Ticaret</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Fatura No" value={fv(fieldValues, 'Fatura No')} onChange={(v) => onFieldChange('Fatura No', v)} locked={locked} />
          <Field label="Fatura Tarihi" value={fv(fieldValues, 'Fatura Tarihi')} onChange={(v) => onFieldChange('Fatura Tarihi', v)} locked={locked} />
          <Field label="Döviz" value={fv(fieldValues, 'Döviz Cinsi')} onChange={(v) => onFieldChange('Döviz Cinsi', v)} locked={locked} />
          <Field label="Fatura Toplamı" value={fv(fieldValues, 'Toplam Fatura Bedeli')} onChange={(v) => onFieldChange('Toplam Fatura Bedeli', v)} locked={locked} />
          <Field label="Teslim Şekli" value={fv(fieldValues, 'Teslim Şekli')} onChange={(v) => onFieldChange('Teslim Şekli', v)} locked={locked} />
          <Field label="Ödeme Şekli" value={fv(fieldValues, 'Ödeme Şekli')} onChange={(v) => onFieldChange('Ödeme Şekli', v)} locked={locked} />
          <Field label="Navlun" value={fv(fieldValues, 'Navlun')} onChange={(v) => onFieldChange('Navlun', v)} locked={locked} />
          <Field label="Sigorta" value={fv(fieldValues, 'Sigorta')} onChange={(v) => onFieldChange('Sigorta', v)} locked={locked} />
          <Field label="Brüt KG" value={fv(fieldValues, 'Brüt Kilo')} onChange={(v) => onFieldChange('Brüt Kilo', v)} locked={locked} />
          <Field label="Net KG" value={fv(fieldValues, 'Net Kilo')} onChange={(v) => onFieldChange('Net Kilo', v)} locked={locked} />
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4">
        <h3 className="text-[13px] font-bold text-text-strong mb-3">Belgeler</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="A.TR / Dolaşım Belgesi" value={fv(fieldValues, 'Dolaşım Belgesi No')} onChange={(v) => onFieldChange('Dolaşım Belgesi No', v)} locked={locked} />
          <Field label="Menşe Belgesi" value={fv(fieldValues, 'Menşe Belgesi No')} onChange={(v) => onFieldChange('Menşe Belgesi No', v)} locked={locked} />
          <Field label="Önceki Belge" value={fv(fieldValues, 'Önceki Belge No')} onChange={(v) => onFieldChange('Önceki Belge No', v)} locked={locked} />
          <Field label="Taşıma Belgesi" value={fv(fieldValues, 'Taşıma Senedi No')} onChange={(v) => onFieldChange('Taşıma Senedi No', v)} locked={locked} />
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4 overflow-x-auto">
        <h3 className="text-[13px] font-bold text-text-strong mb-3">Kalemler ({lineItems.length})</h3>
        <table className="w-full min-w-[920px] border-collapse text-[12.5px]">
          <thead>
            <tr className="text-left text-muted border-b border-line">
              {['#', 'Malzeme / Article', 'GTİP (müşteri)', 'Tanım', 'Miktar', 'Birim', 'Birim Fiyat', 'Toplam', 'Menşe'].map((h) => (
                <th key={h} className="py-2 pr-2 font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineItems.map((item, index) => (
              <tr key={`${item.lineNo}-${index}`} className="border-b border-line/70 align-top">
                <td className="py-2 pr-2 text-muted">{item.lineNo || index + 1}</td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.malzemeNo ?? ''}
                    onChange={(e) => onLineChange(index, { malzemeNo: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2 font-mono"
                    disabled={locked}
                    value={item.gtip === '—' ? '' : (item.gtip ?? '')}
                    onChange={(e) => onLineChange(index, { gtip: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2 min-w-[220px]">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.ticariTanim ?? item.description ?? ''}
                    onChange={(e) => onLineChange(index, { ticariTanim: e.target.value, description: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.quantity === '—' ? '' : (item.quantity ?? '')}
                    onChange={(e) => onLineChange(index, { quantity: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.miktarBirimi ?? ''}
                    onChange={(e) => onLineChange(index, { miktarBirimi: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.birimFiyat === '—' ? '' : (item.birimFiyat ?? '')}
                    onChange={(e) => onLineChange(index, { birimFiyat: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.kiymet === '—' ? '' : (item.kiymet ?? '')}
                    onChange={(e) => onLineChange(index, { kiymet: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    className="w-full h-[28px] rounded border border-line-strong px-2"
                    disabled={locked}
                    value={item.mense === '—' ? '' : (item.mense ?? '')}
                    onChange={(e) => onLineChange(index, { mense: e.target.value })}
                    onBlur={onLineBlur}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
