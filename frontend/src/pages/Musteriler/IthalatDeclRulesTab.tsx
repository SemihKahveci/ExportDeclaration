import { Fragment, useEffect, useMemo, useState } from 'react';
import type { DocumentRule } from '../../types';
import type { IthalatGondericiItem } from '../../services/customers';
import {
  ITHALAT_FIELD_GROUPS,
  sourceOptionsFromRequiredDocs,
  type IthalatFieldRuleDraft,
} from '../../services/ithalatDeclarationFieldRules';
import {
  listIthalatDeclarationFieldRules,
  replaceIthalatDeclarationFieldRules,
} from '../../api/customerApi';
import { Card, CardHead } from '../../components/ui/Card';
import { Field, Select } from '../../components/ui/Fields';
import Button from '../../components/ui/Button';
import { useCan } from '../../permissions/useCan';
import { useToast } from '../../components/ui/Toast';
import { ApiError } from '../../api/apiClient';

interface IthalatDeclRulesTabProps {
  customerId: string;
  gondericiler: IthalatGondericiItem[];
  docRules: DocumentRule[];
}

function emptyDrafts(): IthalatFieldRuleDraft[] {
  return ITHALAT_FIELD_GROUPS.flatMap((group) =>
    group.fields.map((fieldName) => ({
      fieldGroup: group.label,
      fieldName,
      primarySource: '',
      fallbackSource: '',
      status: 'Aktif' as const,
    }))
  );
}

export default function IthalatDeclRulesTab({
  customerId,
  gondericiler,
  docRules,
}: IthalatDeclRulesTabProps) {
  const { can } = useCan();
  const canEdit = can('musteriler.edit');
  const { toast } = useToast();
  const [gondericiNo, setGondericiNo] = useState('');
  const [drafts, setDrafts] = useState<IthalatFieldRuleDraft[]>(emptyDrafts);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const sourceOptions = useMemo(() => {
    const required = docRules
      .filter((r) => r.status === 'Aktif')
      .flatMap((r) => r.requiredDocs ?? []);
    return sourceOptionsFromRequiredDocs(required);
  }, [docRules]);

  useEffect(() => {
    setGondericiNo('');
    setDrafts(emptyDrafts());
  }, [customerId]);

  useEffect(() => {
    if (!customerId || !gondericiNo) {
      setDrafts(emptyDrafts());
      return;
    }
    const no = Number(gondericiNo);
    if (!Number.isFinite(no)) return;
    let cancelled = false;
    setLoading(true);
    listIthalatDeclarationFieldRules(customerId, no)
      .then((rows) => {
        if (cancelled) return;
        const byField = new Map(rows.map((r) => [r.fieldName, r]));
        setDrafts(
          emptyDrafts().map((d) => {
            const hit = byField.get(d.fieldName);
            if (!hit) return d;
            return {
              ...d,
              fieldGroup: hit.fieldGroup || d.fieldGroup,
              primarySource: hit.primarySource,
              fallbackSource: hit.fallbackSource,
              status: hit.status,
            };
          })
        );
      })
      .catch((err) => {
        if (!cancelled) {
          toast(err instanceof ApiError ? err.message : 'İthalat alan kuralları yüklenemedi');
          setDrafts(emptyDrafts());
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customerId, gondericiNo, toast]);

  function patchDraft(fieldName: string, patch: Partial<IthalatFieldRuleDraft>) {
    setDrafts((prev) => prev.map((row) => (row.fieldName === fieldName ? { ...row, ...patch } : row)));
  }

  async function handleSave() {
    if (!canEdit || !gondericiNo) return;
    const no = Number(gondericiNo);
    if (!Number.isFinite(no)) return;
    setSaving(true);
    try {
      await replaceIthalatDeclarationFieldRules(customerId, no, drafts);
      toast('İthalat beyanname kuralları kaydedildi');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Kurallar kaydedilemedi');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="İthalat Beyanname Kuralları"
        sub="Göndericiye özgü kaynak doküman önceliği. Normalize sırasında önce ana kaynak, boşsa ikincil kaynak okunur."
        actions={
          <Button
            variant="primary"
            onClick={() => void handleSave()}
            disabled={!canEdit || !gondericiNo || loading || saving}
            writeCap="musteriler.edit"
          >
            {saving ? 'Kaydediliyor…' : 'Kaydet'}
          </Button>
        }
      />

      <div className="px-[17.5px] py-[14px] border-b border-line">
        <Field label="Gönderici" htmlFor="ith-gon" hint="Liste, Göndericiler sekmesinden gelir.">
          <Select
            id="ith-gon"
            value={gondericiNo}
            onChange={(e) => setGondericiNo(e.target.value)}
            disabled={gondericiler.length === 0}
          >
            <option value="">
              {gondericiler.length ? '— Gönderici seç —' : '— Bu müşteride gönderici tanımlı değil —'}
            </option>
            {gondericiler.map((g) => (
              <option key={g.gondericiNo} value={String(g.gondericiNo)}>
                {g.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {!gondericiNo ? (
        <div className="px-[17.5px] py-10 text-[13px] text-muted">Alanları görmek için önce gönderici seçin.</div>
      ) : loading ? (
        <div className="px-[17.5px] py-10 text-[13px] text-muted">Kurallar yükleniyor…</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-[11px] font-bold uppercase tracking-[.06em] text-muted-2">
                <th className="px-[17.5px] py-2.5">Alan</th>
                <th className="px-[17.5px] py-2.5 w-[220px]">Ana kaynak</th>
                <th className="px-[17.5px] py-2.5 w-[220px]">İkincil kaynak</th>
              </tr>
            </thead>
            <tbody>
              {ITHALAT_FIELD_GROUPS.map((group) => (
                <Fragment key={group.label}>
                  <tr>
                    <td
                      colSpan={3}
                      className="px-[17.5px] py-2 text-[11px] font-semibold uppercase tracking-[.05em] border-t border-[#bfe0d8]"
                      style={{ background: 'var(--accent-tint)', color: 'var(--accent-d)' }}
                    >
                      {group.label}
                    </td>
                  </tr>
                  {group.fields.map((fieldName, idx) => {
                    const draft = drafts.find((d) => d.fieldName === fieldName) ?? {
                      fieldGroup: group.label,
                      fieldName,
                      primarySource: '',
                      fallbackSource: '',
                      status: 'Aktif' as const,
                    };
                    const zebra = idx % 2 === 1;
                    return (
                      <tr
                        key={fieldName}
                        className="border-b border-line"
                        style={{ background: zebra ? '#e8e4d9' : '#ffffff' }}
                      >
                        <td className="px-[17.5px] py-2.5 text-[13px] font-medium text-text-strong">{fieldName}</td>
                        <td className="px-[17.5px] py-2">
                          <Select
                            value={draft.primarySource}
                            disabled={!canEdit}
                            onChange={(e) => patchDraft(fieldName, { primarySource: e.target.value })}
                          >
                            <option value="">— Seçiniz —</option>
                            {sourceOptions.map((opt) => (
                              <option key={`p-${fieldName}-${opt}`} value={opt}>{opt}</option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-[17.5px] py-2">
                          <Select
                            value={draft.fallbackSource}
                            disabled={!canEdit}
                            onChange={(e) => patchDraft(fieldName, { fallbackSource: e.target.value })}
                          >
                            <option value="">— Seçiniz —</option>
                            {sourceOptions.map((opt) => (
                              <option key={`f-${fieldName}-${opt}`} value={opt}>{opt}</option>
                            ))}
                          </Select>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
          <p className="px-[17.5px] py-[10.5px] text-[12px] text-muted border-t border-line">
            Kaynak seçenekleri Evrak Kuralları&apos;ndaki Gerekli Evraklar listesinden gelir. Normalize: ana kaynak doluysa o; değilse ikincil.
          </p>
        </div>
      )}
    </Card>
  );
}
