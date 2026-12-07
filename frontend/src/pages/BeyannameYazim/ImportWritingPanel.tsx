import type { BeyannameLineItem, BeyannameRecord } from '../../types';
import './exportYazim.css';

function fv(fields: Record<string, string>, key: string): string {
  const value = String(fields[key] ?? '').trim();
  return value === '—' || value === '-' ? '' : value;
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

function FieldInput({
  id,
  label,
  value,
  onChange,
  locked,
  mono,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  locked?: boolean;
  mono?: boolean;
  hint?: string;
}) {
  return (
    <div style={{ marginBottom: 10.5 }}>
      <label className="ey-lbl" htmlFor={id}>{label}</label>
      <input
        id={id}
        disabled={locked}
        className={`ey-inp${mono ? ' ey-mono' : ''}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint ? <p className="ey-yard">{hint}</p> : null}
    </div>
  );
}

export default function ImportWritingPanel({
  fieldValues,
  lineItems,
  locked = false,
  onFieldChange,
  onLineChange,
  onLineBlur,
}: ImportWritingPanelProps) {
  return (
    <div className="ey-body">
      <div className="ey-esit">
        <section className="ey-card" aria-labelledby="iy-b1">
          <div className="ey-card-h">
            <div>
              <h3 id="iy-b1"><span className="ey-adim tamam">1</span>Başlık bilgileri</h3>
              <p className="ey-sub">İsteğe bağlı · girilmek zorunda değil</p>
            </div>
          </div>
          <div className="ey-card-b" style={{ display: 'flex', flexDirection: 'column', gap: 12.25 }}>
            <FieldInput
              id="iy-doviz"
              label="Fatura döviz birimi"
              value={fv(fieldValues, 'Döviz Cinsi')}
              onChange={(v) => onFieldChange('Döviz Cinsi', v.toUpperCase())}
              locked={locked}
              mono
              hint="Parse edilen faturadan gelir; isterseniz elle değiştirin."
            />
            <FieldInput
              id="iy-gon"
              label="Gönderici (satıcı / ihracatçı)"
              value={fv(fieldValues, 'Gönderici / İhracatçı Ünvanı')}
              onChange={(v) => onFieldChange('Gönderici / İhracatçı Ünvanı', v)}
              locked={locked}
              hint="Faturadaki satıcı unvanı."
            />
            <FieldInput
              id="iy-ali"
              label="Alıcı (ithalatçı)"
              value={fv(fieldValues, 'Alıcı / İthalatçı Ünvanı')}
              onChange={(v) => onFieldChange('Alıcı / İthalatçı Ünvanı', v)}
              locked={locked}
              hint="Faturadaki / A.TR’deki alıcı unvanı."
            />
          </div>
        </section>

        <section className="ey-card" aria-labelledby="iy-b2">
          <div className="ey-card-h">
            <div>
              <h3 id="iy-b2"><span className="ey-adim tamam">2</span>Fatura bilgileri</h3>
              <p className="ey-sub">Faturada ne yazıyorsa o gelir · alanlar elle değiştirilebilir</p>
            </div>
          </div>
          <div className="ey-card-b">
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '0 21px' }}>
              <div>
                <FieldInput id="iy-fno" label="Fatura no" value={fv(fieldValues, 'Fatura No')} onChange={(v) => onFieldChange('Fatura No', v)} locked={locked} mono />
                <FieldInput id="iy-ftar" label="Fatura tarihi" value={fv(fieldValues, 'Fatura Tarihi')} onChange={(v) => onFieldChange('Fatura Tarihi', v)} locked={locked} />
                <FieldInput id="iy-ftop" label="Fatura toplamı" value={fv(fieldValues, 'Toplam Fatura Bedeli')} onChange={(v) => onFieldChange('Toplam Fatura Bedeli', v)} locked={locked} mono />
                <FieldInput id="iy-teslim" label="Teslim şekli" value={fv(fieldValues, 'Teslim Şekli')} onChange={(v) => onFieldChange('Teslim Şekli', v)} locked={locked} mono />
                <FieldInput id="iy-odeme" label="Ödeme şekli" value={fv(fieldValues, 'Ödeme Şekli')} onChange={(v) => onFieldChange('Ödeme Şekli', v)} locked={locked} />
              </div>
              <div>
                <FieldInput id="iy-navlun" label="Navlun" value={fv(fieldValues, 'Navlun')} onChange={(v) => onFieldChange('Navlun', v)} locked={locked} mono />
                <FieldInput id="iy-sigorta" label="Sigorta" value={fv(fieldValues, 'Sigorta')} onChange={(v) => onFieldChange('Sigorta', v)} locked={locked} mono />
                <FieldInput id="iy-brut" label="Brüt kilo" value={fv(fieldValues, 'Brüt Kilo')} onChange={(v) => onFieldChange('Brüt Kilo', v)} locked={locked} mono />
                <FieldInput id="iy-net" label="Net kilo" value={fv(fieldValues, 'Net Kilo')} onChange={(v) => onFieldChange('Net Kilo', v)} locked={locked} mono />
                <FieldInput id="iy-tasima" label="Taşıma şekli" value={fv(fieldValues, 'Taşıma Şekli')} onChange={(v) => onFieldChange('Taşıma Şekli', v)} locked={locked} />
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="ey-card" aria-labelledby="iy-b3">
        <div className="ey-card-h">
          <div>
            <h3 id="iy-b3"><span className="ey-adim tamam">3</span>Fatura açıklaması</h3>
            <p className="ey-sub">XML/fatura notu olduğu gibi</p>
          </div>
        </div>
        <div className="ey-card-b">
          <textarea
            disabled={locked}
            className="ey-mono"
            placeholder="Parse notu / kap-kilo özeti burada görünür…"
            style={{
              width: '100%',
              minHeight: 88,
              fontSize: 12.5,
              fontWeight: 500,
              color: 'var(--text-strong)',
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              borderRadius: 10,
              padding: '10.5px 12.25px',
              lineHeight: 1.6,
              resize: 'vertical',
            }}
            value={fv(fieldValues, 'Açıklama / Not Alanı')}
            onChange={(e) => onFieldChange('Açıklama / Not Alanı', e.target.value)}
          />
        </div>
      </section>

      <section className="ey-card" aria-labelledby="iy-b4">
        <div className="ey-card-h">
          <div>
            <h3 id="iy-b4"><span className="ey-adim tamam">4</span>Belgeler</h3>
            <p className="ey-sub">A.TR / menşe / önceki belge · ithalat</p>
          </div>
        </div>
        <div className="ey-card-b">
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '0 21px' }}>
            <div>
              <FieldInput id="iy-atr" label="A.TR / dolaşım belgesi" value={fv(fieldValues, 'Dolaşım Belgesi No')} onChange={(v) => onFieldChange('Dolaşım Belgesi No', v)} locked={locked} mono />
              <FieldInput id="iy-mense-belge" label="Menşe belgesi" value={fv(fieldValues, 'Menşe Belgesi No')} onChange={(v) => onFieldChange('Menşe Belgesi No', v)} locked={locked} mono />
            </div>
            <div>
              <FieldInput id="iy-onceki" label="Önceki belge" value={fv(fieldValues, 'Önceki Belge No')} onChange={(v) => onFieldChange('Önceki Belge No', v)} locked={locked} mono />
              <FieldInput id="iy-tasima-belge" label="Taşıma belgesi" value={fv(fieldValues, 'Taşıma Senedi No')} onChange={(v) => onFieldChange('Taşıma Senedi No', v)} locked={locked} mono />
            </div>
          </div>
        </div>
      </section>

      <section className="ey-card" aria-labelledby="iy-b5">
        <div className="ey-card-h">
          <div>
            <h3 id="iy-b5"><span className="ey-adim tamam">5</span>Kalemler</h3>
            <p className="ey-sub">{lineItems.length} satır · Item / Malzeme (GTİP faturada yok)</p>
          </div>
        </div>
        <div className="ey-card-b" style={{ overflowX: 'auto' }}>
          <table className="w-full min-w-[920px] border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left text-muted border-b border-line">
                {['#', 'Eşya (Item)', 'Malzeme', 'Tanım', 'Miktar', 'Birim', 'Birim Fiyat', 'Toplam', 'Menşe'].map((h) => (
                  <th key={h} className="py-2 pr-2 font-bold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item, index) => (
                <tr key={`${item.lineNo}-${index}`} className="border-b border-line/70 align-top">
                  <td className="py-2 pr-2 text-muted">{item.lineNo || index + 1}</td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp ey-mono" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.esyaNo ?? ''} onChange={(e) => onLineChange(index, { esyaNo: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp ey-mono" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.malzemeNo ?? ''} onChange={(e) => onLineChange(index, { malzemeNo: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2 min-w-[220px]">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.ticariTanim ?? item.description ?? ''} onChange={(e) => onLineChange(index, { ticariTanim: e.target.value, description: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.quantity === '—' ? '' : (item.quantity ?? '')} onChange={(e) => onLineChange(index, { quantity: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.miktarBirimi ?? ''} onChange={(e) => onLineChange(index, { miktarBirimi: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.birimFiyat === '—' ? '' : (item.birimFiyat ?? '')} onChange={(e) => onLineChange(index, { birimFiyat: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.kiymet === '—' ? '' : (item.kiymet ?? '')} onChange={(e) => onLineChange(index, { kiymet: e.target.value })} onBlur={onLineBlur} />
                  </td>
                  <td className="py-2 pr-2">
                    <input className="ey-inp" style={{ height: 28, padding: '0 8px' }} disabled={locked} value={item.mense === '—' ? '' : (item.mense ?? '')} onChange={(e) => onLineChange(index, { mense: e.target.value })} onBlur={onLineBlur} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
