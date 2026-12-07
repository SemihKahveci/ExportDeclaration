import { useEffect, useState } from 'react';
import type { BeyannameLineItem, BeyannameRecord } from '../../types';
import { apiGetJson } from '../../api/apiClient';
import './exportYazim.css';

function fv(fields: Record<string, string>, key: string): string {
  const value = String(fields[key] ?? '').trim();
  return value === '—' || value === '-' ? '' : value;
}

function parseStoredId(raw: string): number | null {
  const n = Number(String(raw).trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function partyLabel(no: number | null, unvan: string): string {
  const name = unvan.trim();
  if (no != null && name) return `${no} – ${name}`;
  if (no != null) return String(no);
  return name;
}

const EVRIM_GONDEREN_KEY = 'Gönderici Evrim No';
const EVRIM_ALICI_KEY = 'Alıcı Evrim No';

type GonderenHit = { gonderenNo: number; unvan: string; vergiNo: string; label: string };
type AliciHit = { aliciNo: number; aliciUnvan: string; adres: string; label: string; ulke?: string };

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
  record,
  fieldValues,
  lineItems,
  locked = false,
  onFieldChange,
  onLineChange,
  onLineBlur,
}: ImportWritingPanelProps) {
  const initialGonderenNo = parseStoredId(fv(fieldValues, EVRIM_GONDEREN_KEY));
  const initialAliciNo = parseStoredId(fv(fieldValues, EVRIM_ALICI_KEY));
  const [gonderenNo, setGonderenNo] = useState<number | null>(() => initialGonderenNo);
  const [gonderenQ, setGonderenQ] = useState(() =>
    partyLabel(initialGonderenNo, fv(fieldValues, 'Gönderici / İhracatçı Ünvanı'))
  );
  const [gonderenHits, setGonderenHits] = useState<GonderenHit[]>([]);
  const [aliciNo, setAliciNo] = useState<number | null>(() => initialAliciNo);
  const [aliciQ, setAliciQ] = useState(() =>
    partyLabel(initialAliciNo, fv(fieldValues, 'Alıcı / İthalatçı Ünvanı'))
  );
  const [aliciHits, setAliciHits] = useState<AliciHit[]>([]);

  useEffect(() => {
    const nextGonderenNo = parseStoredId(fv(fieldValues, EVRIM_GONDEREN_KEY));
    const nextAliciNo = parseStoredId(fv(fieldValues, EVRIM_ALICI_KEY));
    const gonderenName = fv(fieldValues, 'Gönderici / İhracatçı Ünvanı');
    const aliciName = fv(fieldValues, 'Alıcı / İthalatçı Ünvanı');
    setGonderenNo(nextGonderenNo);
    setAliciNo(nextAliciNo);
    setGonderenQ((prev) => partyLabel(nextGonderenNo, gonderenName) || prev);
    setAliciQ((prev) => partyLabel(nextAliciNo, aliciName) || prev);
    setGonderenHits([]);
    setAliciHits([]);
  }, [
    record.id,
    fieldValues[EVRIM_GONDEREN_KEY],
    fieldValues[EVRIM_ALICI_KEY],
    fieldValues['Gönderici / İhracatçı Ünvanı'],
    fieldValues['Alıcı / İthalatçı Ünvanı'],
  ]);

  async function searchGonderen(q: string) {
    setGonderenQ(q);
    onFieldChange('Gönderici / İhracatçı Ünvanı', q);
    setGonderenNo(null);
    onFieldChange(EVRIM_GONDEREN_KEY, '');
    if (!q.trim()) {
      setGonderenHits([]);
      return;
    }
    try {
      const result = await apiGetJson<{ items: GonderenHit[] }>(`/api/evrim-lookup/gonderen?q=${encodeURIComponent(q)}&limit=12`);
      setGonderenHits(result?.items ?? []);
    } catch {
      setGonderenHits([]);
    }
  }

  async function searchAlici(q: string) {
    setAliciQ(q);
    onFieldChange('Alıcı / İthalatçı Ünvanı', q);
    setAliciNo(null);
    onFieldChange(EVRIM_ALICI_KEY, '');
    if (!gonderenNo || !q.trim()) {
      setAliciHits([]);
      return;
    }
    try {
      const result = await apiGetJson<{ items: AliciHit[] }>(
        `/api/evrim-lookup/alici?musteriNo=${gonderenNo}&q=${encodeURIComponent(q)}&limit=20`
      );
      setAliciHits(result?.items ?? []);
    } catch {
      setAliciHits([]);
    }
  }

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

            <div>
              <label className="ey-lbl" htmlFor="iy-gon">
                Gönderici (satıcı / ihracatçı) <span className="ey-opt">· isteğe bağlı</span>
              </label>
              <input
                id="iy-gon"
                disabled={locked}
                className="ey-inp"
                value={gonderenQ}
                placeholder="Ad veya Evrim ID"
                onChange={(e) => void searchGonderen(e.target.value)}
              />
              {gonderenHits.length > 0 && (
                <div className="ey-hitlist" style={{ marginTop: 4 }}>
                  {gonderenHits.map((hit) => (
                    <button
                      key={hit.gonderenNo}
                      type="button"
                      onClick={() => {
                        setGonderenNo(hit.gonderenNo);
                        setGonderenQ(hit.label || partyLabel(hit.gonderenNo, hit.unvan));
                        setGonderenHits([]);
                        onFieldChange(EVRIM_GONDEREN_KEY, String(hit.gonderenNo));
                        onFieldChange('Gönderici / İhracatçı Ünvanı', hit.unvan);
                        if (hit.vergiNo) onFieldChange('Gönderici VKN', hit.vergiNo);
                      }}
                    >
                      {hit.label}
                    </button>
                  ))}
                </div>
              )}
              {gonderenNo != null
                ? <p className="ey-yard" style={{ color: 'var(--ok)' }}>Evrim ID: {gonderenNo}</p>
                : <p className="ey-yard">Yeni talepteki gönderici buraya düşer; isterseniz ad/ID ile yeniden seçin.</p>}
            </div>

            <div>
              <label className="ey-lbl" htmlFor="iy-ali">
                Alıcı (ithalatçı) <span className="ey-opt">· isteğe bağlı</span>
              </label>
              <input
                id="iy-ali"
                className="ey-inp"
                value={aliciQ}
                placeholder={gonderenNo ? 'Ad veya Evrim ID' : 'Önce gönderici seçin'}
                disabled={locked || !gonderenNo}
                onChange={(e) => void searchAlici(e.target.value)}
              />
              {aliciHits.length > 0 && (
                <div className="ey-hitlist" style={{ marginTop: 4 }}>
                  {aliciHits.map((hit) => (
                    <button
                      key={`${hit.aliciNo}-${hit.adres}`}
                      type="button"
                      onClick={() => {
                        setAliciNo(hit.aliciNo);
                        setAliciQ(hit.label || partyLabel(hit.aliciNo, hit.aliciUnvan));
                        setAliciHits([]);
                        onFieldChange(EVRIM_ALICI_KEY, String(hit.aliciNo));
                        onFieldChange('Alıcı / İthalatçı Ünvanı', hit.aliciUnvan);
                        if (hit.adres) onFieldChange('Alıcı / İthalatçı Adresi', hit.adres);
                      }}
                    >
                      <div>{hit.label}</div>
                      {hit.adres && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{hit.adres}</div>}
                    </button>
                  ))}
                </div>
              )}
              {aliciNo != null
                ? <p className="ey-yard" style={{ color: 'var(--ok)' }}>Evrim ID: {aliciNo}</p>
                : <p className="ey-yard">Müşteri unvanı buraya düşer; gönderici seçiliyse Evrim alıcı kartından da seçebilirsiniz.</p>}
            </div>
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
                    <input
                      className="ey-inp ey-mono"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.esyaNo ?? ''}
                      onChange={(e) => onLineChange(index, { esyaNo: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp ey-mono"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.malzemeNo ?? ''}
                      onChange={(e) => onLineChange(index, { malzemeNo: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2 min-w-[220px]">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.ticariTanim ?? item.description ?? ''}
                      onChange={(e) => onLineChange(index, { ticariTanim: e.target.value, description: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.quantity === '—' ? '' : (item.quantity ?? '')}
                      onChange={(e) => onLineChange(index, { quantity: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.miktarBirimi ?? ''}
                      onChange={(e) => onLineChange(index, { miktarBirimi: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.birimFiyat === '—' ? '' : (item.birimFiyat ?? '')}
                      onChange={(e) => onLineChange(index, { birimFiyat: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
                      disabled={locked}
                      value={item.kiymet === '—' ? '' : (item.kiymet ?? '')}
                      onChange={(e) => onLineChange(index, { kiymet: e.target.value })}
                      onBlur={onLineBlur}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className="ey-inp"
                      style={{ height: 28, padding: '0 8px' }}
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
        </div>
      </section>
    </div>
  );
}
