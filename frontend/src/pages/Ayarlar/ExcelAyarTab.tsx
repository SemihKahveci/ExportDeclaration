import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import {
  deleteIhracatExcelMusteri,
  saveIhracatExcelGenel,
  saveIhracatExcelMusteri,
  type IhracatExcelAyar,
  type IhracatExcelKural,
  type IhracatExcelMusteriKural,
  type KapKaynak,
  type TasimaSekli,
} from '../../api/ihracatExcelAyarApi';
import { apiGetJson, ApiError } from '../../api/apiClient';
import { Card, CardBody, CardHead } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import SearchableCodeField from '../../components/ui/SearchableCodeField';
import { useToast } from '../../components/ui/Toast';
import {
  loadEvrimCodeOptions,
  peekEvrimCodeOptions,
} from '../BeyannameYazim/evrimCodeOptionsCache';
import { toSearchableKapOptions } from '../BeyannameYazim/searchCodeOption';

const TASIMA: TasimaSekli[] = ['Karayolu', 'Havayolu', 'Denizyolu'];
const FATURADAKI = 'Faturadaki kap cinsi';
const FATURA_OPTION = { code: 'fatura', label: FATURADAKI, terms: ['Faturadaki', 'fatura'] };

type GenelDraft = Omit<IhracatExcelKural, 'id'> & { id?: string; key: string };
type MusteriDraft = Omit<IhracatExcelMusteriKural, 'id'> & { id?: string };

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

function emptyGenel(): GenelDraft {
  return {
    key: `g-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    tasimaSekilleri: ['Karayolu'],
    kapKaynak: 'fatura',
    kapSabit: '',
    ambalaj: '',
  };
}

function kapDisplay(
  kapKaynak: KapKaynak,
  kapSabit: string,
  kapOptions: Array<{ kod: string; label: string }>
): string {
  if (kapKaynak === 'fatura') return FATURADAKI;
  return kapOptions.find((opt) => opt.kod === kapSabit)?.label || kapSabit || '';
}

function applyKapCode(
  code: string
): { kapKaynak: KapKaynak; kapSabit: string } {
  if (code === 'fatura' || !code) return { kapKaynak: 'fatura', kapSabit: '' };
  return { kapKaynak: 'sabit', kapSabit: code };
}

interface ExcelAyarTabProps {
  ayar: IhracatExcelAyar;
  onChange: (next: IhracatExcelAyar) => void;
}

export default function ExcelAyarTab({ ayar, onChange }: ExcelAyarTabProps) {
  const { toast } = useToast();
  const [genel, setGenel] = useState<GenelDraft[]>(
    () => ayar.genel.map((row) => ({ ...row, key: row.id }))
  );
  const [musteri, setMusteri] = useState<IhracatExcelMusteriKural[]>(ayar.musteri);
  const [savingGenel, setSavingGenel] = useState(false);
  const [draft, setDraft] = useState<MusteriDraft | null>(null);
  const [gonderenQ, setGonderenQ] = useState('');
  const [gonderenHits, setGonderenHits] = useState<Array<{ gonderenNo: number; unvan: string; label: string }>>([]);
  const [kapList, setKapList] = useState(() => peekEvrimCodeOptions().kap);

  useEffect(() => {
    let cancelled = false;
    void loadEvrimCodeOptions()
      .then((codes) => {
        if (!cancelled) setKapList(codes.kap);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const kapSearchOptions = useMemo(() => toSearchableKapOptions(kapList), [kapList]);

  const uncovered = useMemo(() => {
    const used = new Set(genel.flatMap((row) => row.tasimaSekilleri));
    return TASIMA.filter((mode) => !used.has(mode));
  }, [genel]);

  function toggleMode(rowKey: string, mode: TasimaSekli) {
    setGenel((prev) => prev.map((row) => {
      if (row.key !== rowKey) return row;
      const has = row.tasimaSekilleri.includes(mode);
      if (has && row.tasimaSekilleri.length === 1) {
        toast('En az bir taşıma şekli seçili olmalı');
        return row;
      }
      if (!has && genel.some((other) => other.key !== rowKey && other.tasimaSekilleri.includes(mode))) {
        toast(`${mode} başka bir kuralda seçili`);
        return row;
      }
      const next = has
        ? row.tasimaSekilleri.filter((item) => item !== mode)
        : [...row.tasimaSekilleri, mode];
      return { ...row, tasimaSekilleri: next };
    }));
  }

  async function handleSaveGenel() {
    setSavingGenel(true);
    try {
      const next = await saveIhracatExcelGenel(genel.map(({ id, tasimaSekilleri, kapKaynak, kapSabit, ambalaj }) => ({
        id,
        tasimaSekilleri,
        kapKaynak,
        kapSabit,
        ambalaj,
      })));
      onChange(next);
      setGenel(next.genel.map((row) => ({ ...row, key: row.id })));
      setMusteri(next.musteri);
      toast('Genel değerler kaydedildi');
    } catch (err) {
      toast(errorMessage(err, 'Genel değerler kaydedilemedi'));
    } finally {
      setSavingGenel(false);
    }
  }

  async function searchGonderen(q: string) {
    setGonderenQ(q);
    if (!q.trim()) {
      setGonderenHits([]);
      return;
    }
    try {
      const result = await apiGetJson<{ items: Array<{ gonderenNo: number; unvan: string; label: string }> }>(
        `/api/evrim-lookup/gonderen?q=${encodeURIComponent(q)}&limit=12`
      );
      setGonderenHits(result.items);
    } catch {
      setGonderenHits([]);
    }
  }

  async function saveMusteriDraft() {
    if (!draft) return;
    try {
      const next = await saveIhracatExcelMusteri(draft);
      onChange(next);
      setMusteri(next.musteri);
      setDraft(null);
      setGonderenHits([]);
      setGonderenQ('');
      toast('Müşteri kuralı kaydedildi');
    } catch (err) {
      toast(errorMessage(err, 'Müşteri kuralı kaydedilemedi'));
    }
  }

  async function removeMusteri(id: string) {
    try {
      const next = await deleteIhracatExcelMusteri(id);
      onChange(next);
      setMusteri(next.musteri);
      toast('Müşteri kuralı kaldırıldı');
    } catch (err) {
      toast(errorMessage(err, 'Kural silinemedi'));
    }
  }

  const chip = (on: boolean) =>
    `h-7 px-2.5 rounded-md text-[12px] font-semibold border ${on ? 'border-accent bg-accent-tint text-accent' : 'border-line-strong text-muted bg-surface'}`;
  const th = 'text-left text-[11px] font-bold uppercase tracking-[.04em] text-muted px-3 py-2.5 border-b border-line whitespace-nowrap';
  const td = 'px-3 py-2.5 border-b border-line align-middle';
  const kapInput = 'h-7 w-[190px] rounded-md border border-line-strong bg-surface px-2 text-[12px] font-mono text-text focus:outline-none focus:border-accent';
  const ambInput = 'h-7 w-[110px] rounded-md border border-line-strong bg-surface px-2 text-[12px] font-mono text-text focus:outline-none focus:border-accent';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[15px] font-bold text-text-strong">İhracat Excel Aktarımı</h2>
        <p className="text-[12.5px] text-muted mt-1 max-w-[620px] leading-relaxed">
          Evrim Excel K (kap cinsi) ve W (ambalaj) kolonları. Kap cinsi Evrim listesinden gelir; kod (BI) ya da ad (Kap) yazarak arayın.
        </p>
      </div>

      <Card>
        <CardHead
          title="Genel değerler"
          sub="Taşıma şekline göre bütün müşterilere uygulanır · bir kuralda bir ya da birden fazla taşıma şekli seçilebilir"
          actions={
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="default"
                icon={Plus}
                disabled={uncovered.length === 0}
                onClick={() => setGenel((prev) => [...prev, { ...emptyGenel(), tasimaSekilleri: [uncovered[0]!] }])}
              >
                Kural Ekle
              </Button>
              <Button size="sm" variant="primary" icon={Save} disabled={savingGenel} onClick={() => void handleSaveGenel()}>
                Kaydet
              </Button>
            </div>
          }
        />
        <CardBody className="!p-0 overflow-visible">
          <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full border-collapse min-w-[720px]">
            <thead>
              <tr>
                <th className={th}>Taşıma şekli</th>
                <th className={th}>Kap cinsi · K kolonu</th>
                <th className={th}>Ambalaj · W kolonu</th>
                <th className={`${th} text-right`} />
              </tr>
            </thead>
            <tbody>
              {genel.length === 0 && (
                <tr>
                  <td colSpan={4} className={`${td} text-[13px] text-muted`}>Henüz genel kural yok.</td>
                </tr>
              )}
              {genel.map((row) => (
                <tr key={row.key}>
                  <td className={td}>
                    <div className="flex gap-[5px] flex-wrap" role="group" aria-label="Taşıma şekli">
                      {TASIMA.map((mode) => {
                        const on = row.tasimaSekilleri.includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={on}
                            className={chip(on)}
                            onClick={() => toggleMode(row.key, mode)}
                          >
                            {on ? '✓ ' : ''}{mode}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className={td}>
                    <SearchableCodeField
                      className={kapInput}
                      value={row.kapKaynak === 'fatura' ? 'fatura' : row.kapSabit}
                      displayValue={kapDisplay(row.kapKaynak, row.kapSabit, kapList)}
                      options={kapSearchOptions}
                      extraOptions={[FATURA_OPTION]}
                      placeholder="Kod ya da ad yazın"
                      onSelect={(code) => {
                        const nextKap = applyKapCode(code);
                        setGenel((prev) => prev.map((item) => item.key === row.key
                          ? { ...item, ...nextKap }
                          : item));
                      }}
                      onInvalid={(raw) => toast(`Kap cinsi listesinde bulunamadı: ${raw}`)}
                    />
                  </td>
                  <td className={td}>
                    <input
                      className={ambInput}
                      aria-label="Ambalaj"
                      value={row.ambalaj}
                      onChange={(e) => setGenel((prev) => prev.map((item) => item.key === row.key ? { ...item, ambalaj: e.target.value } : item))}
                    />
                  </td>
                  <td className={`${td} text-right`}>
                    <Button
                      size="sm"
                      variant="default"
                      icon={Trash2}
                      onClick={() => setGenel((prev) => prev.filter((item) => item.key !== row.key))}
                    >
                      Kaldır
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {uncovered.length > 0 ? (
            <p className="text-[12.5px] font-semibold text-warn px-[17px] py-2.5">
              {uncovered.join(', ')} için genel kural yok; bu taşıma şeklinde kap cinsi faturadan alınır, ambalaj boş kalır.
            </p>
          ) : (
            <p className="text-[12.5px] text-muted px-[17px] py-2.5">
              Her taşıma şekli yalnız bir kuralda seçilebilir.
            </p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHead
          title="Müşteriye özel değerler"
          sub="Listede olan müşteride, seçili taşıma şekillerinde genel değer yerine bu değerler kullanılır"
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={Plus}
              disabled={!!draft}
              onClick={() => setDraft({
                gonderenNo: 0,
                gonderenUnvan: '',
                tasimaSekilleri: ['Karayolu'],
                kapKaynak: 'fatura',
                kapSabit: '',
                ambalaj: '',
              })}
            >
              Müşteri Ekle
            </Button>
          }
        />
        <CardBody className="!p-0 overflow-visible">
          <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full border-collapse min-w-[860px]">
            <thead>
              <tr>
                <th className={th}>Müşteri</th>
                <th className={th}>Taşıma şekli</th>
                <th className={th}>Kap cinsi · K kolonu</th>
                <th className={th}>Ambalaj · W kolonu</th>
                <th className={`${th} text-right`} />
              </tr>
            </thead>
            <tbody>
              {musteri.map((row) => (
                <tr key={row.id}>
                  <td className={td}>
                    <span className="font-mono text-[13px]">{row.gonderenNo}</span>
                    <span className="text-[13px]"> – {row.gonderenUnvan || 'Müşteri'}</span>
                  </td>
                  <td className={td}>
                    <span className="text-[12.5px] text-muted">{row.tasimaSekilleri.join(', ')}</span>
                  </td>
                  <td className={td}>
                    <span className="text-[12.5px] font-mono">
                      {kapDisplay(row.kapKaynak, row.kapSabit, kapList)}
                    </span>
                  </td>
                  <td className={td}>
                    <span className="text-[12.5px] font-mono">{row.ambalaj || '—'}</span>
                  </td>
                  <td className={`${td} text-right`}>
                    <Button size="sm" variant="default" icon={Trash2} onClick={() => void removeMusteri(row.id)}>
                      Kaldır
                    </Button>
                  </td>
                </tr>
              ))}

              {draft && (
                <tr className="bg-accent-tint/40">
                  <td className={td}>
                    <input
                      className="h-7 min-w-[260px] w-full rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-text focus:outline-none focus:border-accent"
                      placeholder="Müşteri seçin · ad ya da Evrim ID"
                      value={gonderenQ}
                      onChange={(e) => void searchGonderen(e.target.value)}
                      aria-label="Müşteri"
                    />
                    {gonderenHits.length > 0 && (
                      <div className="mt-1 max-h-36 overflow-auto rounded-md border border-line bg-surface">
                        {gonderenHits.map((hit) => (
                          <button
                            key={hit.gonderenNo}
                            type="button"
                            className="w-full text-left px-2.5 py-1.5 text-[12.5px] hover:bg-surface-2 border-b border-line last:border-0"
                            onClick={() => {
                              setDraft((prev) => prev ? { ...prev, gonderenNo: hit.gonderenNo, gonderenUnvan: hit.unvan } : prev);
                              setGonderenQ(hit.label);
                              setGonderenHits([]);
                            }}
                          >
                            {hit.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {draft.gonderenNo > 0
                      ? <span className="block mt-1 text-[11.5px] text-ok font-semibold">{draft.gonderenNo} – {draft.gonderenUnvan}</span>
                      : <span className="block mt-1 text-[11.5px] text-muted">Evrim gönderici listesinden</span>}
                  </td>
                  <td className={td}>
                    <div className="flex gap-[5px] flex-wrap">
                      {TASIMA.map((mode) => {
                        const on = draft.tasimaSekilleri.includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            className={chip(on)}
                            onClick={() => setDraft((prev) => {
                              if (!prev) return prev;
                              const has = prev.tasimaSekilleri.includes(mode);
                              if (has && prev.tasimaSekilleri.length === 1) return prev;
                              const next = has ? prev.tasimaSekilleri.filter((m) => m !== mode) : [...prev.tasimaSekilleri, mode];
                              return { ...prev, tasimaSekilleri: next };
                            })}
                          >
                            {on ? '✓ ' : ''}{mode}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className={td}>
                    <SearchableCodeField
                      className={kapInput}
                      value={draft.kapKaynak === 'fatura' ? 'fatura' : draft.kapSabit}
                      displayValue={kapDisplay(draft.kapKaynak, draft.kapSabit, kapList)}
                      options={kapSearchOptions}
                      extraOptions={[FATURA_OPTION]}
                      placeholder="Kod ya da ad yazın"
                      onSelect={(code) => {
                        const nextKap = applyKapCode(code);
                        setDraft((prev) => prev ? { ...prev, ...nextKap } : prev);
                      }}
                      onInvalid={(raw) => toast(`Kap cinsi listesinde bulunamadı: ${raw}`)}
                    />
                  </td>
                  <td className={td}>
                    <input
                      className={ambInput}
                      aria-label="Ambalaj"
                      value={draft.ambalaj}
                      onChange={(e) => setDraft((prev) => prev ? { ...prev, ambalaj: e.target.value } : prev)}
                    />
                  </td>
                  <td className={`${td} text-right whitespace-nowrap`}>
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="default" onClick={() => { setDraft(null); setGonderenHits([]); setGonderenQ(''); }}>
                        Vazgeç
                      </Button>
                      <Button size="sm" variant="primary" disabled={!draft.gonderenNo} onClick={() => void saveMusteriDraft()}>
                        Ekle
                      </Button>
                    </div>
                  </td>
                </tr>
              )}

              {musteri.length === 0 && !draft && (
                <tr>
                  <td colSpan={5} className={`${td} text-[13px] text-muted`}>Müşteriye özel kural yok.</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          <p className="text-[12.5px] text-muted px-[17px] py-2.5">
            Kap cinsi Evrim kap cinsi listesinden gelir; kod (BI) ya da ad (Kap) yazarak arayın. Müşteri ad ya da Evrim ID&apos;siyle aranır.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
