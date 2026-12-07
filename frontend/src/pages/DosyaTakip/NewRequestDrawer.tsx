import { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import Drawer from '../../components/ui/Drawer';
import Button from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Fields';
import Note from '../../components/ui/Note';
import UploadBox from '../../components/ui/UploadBox';
import { customersService, type IthalatGondericiItem } from '../../services/customers';
import { usersService } from '../../services/users';
import type { AssignableUser } from '../../api/userApi';
import type { CustomerListItem } from '../../types';

export interface NewRequestPayload {
  customerId: string;
  customerName: string;
  customerCity: string;
  operationType: string;
  transportMode: string;
  assigneeName: string | null;
  cutoffAt: string | null;
  gondericiNo?: number | null;
  gondericiAdi?: string | null;
  files: File[];
}

interface NewRequestDrawerProps {
  open: boolean;
  onClose: () => void;
  onSave: (payload: NewRequestPayload) => void | Promise<void>;
}

function parseCityFromMeta(meta?: string): string {
  if (!meta) return '—';
  return meta.split(' · ')[0]?.trim() || '—';
}

export default function NewRequestDrawer({ open, onClose, onSave }: NewRequestDrawerProps) {
  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [allMtUsers, setAllMtUsers] = useState<AssignableUser[]>([]);
  const [allMtMgrUsers, setAllMtMgrUsers] = useState<AssignableUser[]>([]);
  const [operators, setOperators] = useState<AssignableUser[]>([]);
  const [selectedCustId, setSelectedCustId] = useState('');
  const [operationType, setOperationType] = useState('İhracat');
  const [transportMode, setTransportMode] = useState('Karayolu');
  const [assigneeName, setAssigneeName] = useState('');
  const [cutoffAt, setCutoffAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [gondericiler, setGondericiler] = useState<IthalatGondericiItem[]>([]);
  const [gondericiNo, setGondericiNo] = useState('');
  const [gondericiLoading, setGondericiLoading] = useState(false);

  const isIthalat = operationType === 'İthalat';

  useEffect(() => {
    Promise.all([
      customersService.getCustomerList(),
      usersService.getAssignableUsers(),
    ]).then(([list, assignable]) => {
      setCustomers(list);
      setAllMtUsers(assignable.filter((u) => u.role === 'MT'));
      setAllMtMgrUsers(assignable.filter((u) => u.role === 'MT Yönetici'));
      setOperators(assignable.filter((u) => u.role === 'Operasyon'));
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setSelectedCustId('');
    setOperationType('İhracat');
    setTransportMode('Karayolu');
    setAssigneeName('');
    setCutoffAt('');
    setSaving(false);
    setSelectedFiles([]);
    setGondericiler([]);
    setGondericiNo('');
    setGondericiLoading(false);
  }, [open]);

  useEffect(() => {
    if (!isIthalat) {
      setGondericiler([]);
      setGondericiNo('');
      setGondericiLoading(false);
      return;
    }
    if (!selectedCustId) {
      setGondericiler([]);
      setGondericiNo('');
      return;
    }
    let cancelled = false;
    setGondericiLoading(true);
    setGondericiNo('');
    customersService
      .getIthalatGondericiler(selectedCustId)
      .then((data) => {
        if (cancelled) return;
        setGondericiler(data.items);
      })
      .catch(() => {
        if (cancelled) return;
        setGondericiler([]);
      })
      .finally(() => {
        if (!cancelled) setGondericiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isIthalat, selectedCustId]);

  const selectedCustomer = customers.find((c) => c.id === selectedCustId) ?? null;
  const assignedMt = allMtUsers.find((u) => u.id === selectedCustomer?.assignedMtUserId);
  const assignedMtMgr = allMtMgrUsers.find((u) => u.id === selectedCustomer?.assignedMtManagerUserId);
  const noMtAssigned = selectedCustId && selectedCustomer && !selectedCustomer.assignedMtUserId;
  const selectedGonderici = gondericiler.find((g) => String(g.gondericiNo) === gondericiNo) ?? null;
  const ithalatNeedsGonderici = isIthalat && (!selectedGonderici || gondericiler.length === 0);
  const canSave = Boolean(selectedCustId) && !saving && !ithalatNeedsGonderici && !gondericiLoading;

  async function handleSave() {
    if (!selectedCustomer || !canSave) return;
    setSaving(true);
    try {
      await onSave({
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerCity: parseCityFromMeta(selectedCustomer.meta),
        operationType,
        transportMode,
        assigneeName: assigneeName.trim() || assignedMt?.name || null,
        cutoffAt: cutoffAt ? new Date(cutoffAt).toISOString() : null,
        gondericiNo: isIthalat ? selectedGonderici?.gondericiNo ?? null : null,
        gondericiAdi: isIthalat ? selectedGonderici?.gondericiAdi ?? null : null,
        files: selectedFiles,
      });
    } finally {
      setSaving(false);
    }
  }

  let gondericiPlaceholder = '— Gönderici seç —';
  let gondericiHint = 'Seçilen müşterinin gönderici listesinden gelir · Müşteriler › Göndericiler';
  if (!selectedCustId) {
    gondericiPlaceholder = '— Önce müşteri seçin —';
    gondericiHint = 'Müşteri seçilince o müşterinin göndericileri listelenir.';
  } else if (gondericiLoading) {
    gondericiPlaceholder = '— Göndericiler yükleniyor —';
  } else if (gondericiler.length === 0) {
    gondericiPlaceholder = '— Bu müşteride gönderici tanımlı değil —';
    gondericiHint = 'Müşteri ünvanı CSV ile eşleşmiyor veya gönderici yok · Müşteriler › Göndericiler';
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Yeni Talep"
      subtitle="Yeni bir operasyon dosyası oluştur"
      footer={
        <>
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={handleSave} disabled={!canSave} writeCap="dosya_takip.edit">
            {saving ? 'Kaydediliyor…' : 'Talebi Kaydet'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="İşlem Tipi" htmlFor="nr-islem" required>
            <Select id="nr-islem" value={operationType} onChange={(e) => setOperationType(e.target.value)}>
              <option>İhracat</option>
              <option>İthalat</option>
              <option>Transit</option>
              <option>Antrepo</option>
            </Select>
          </Field>
          <Field label="Taşıma Şekli" htmlFor="nr-tasima">
            <Select id="nr-tasima" value={transportMode} onChange={(e) => setTransportMode(e.target.value)}>
              <option>Karayolu</option>
              <option>Denizyolu</option>
              <option>Havayolu</option>
            </Select>
          </Field>
        </div>

        <Field label="Müşteri" htmlFor="nr-musteri" required>
          <Select
            id="nr-musteri"
            value={selectedCustId}
            onChange={(e) => setSelectedCustId(e.target.value)}
          >
            <option value="">— Müşteri seç —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>

        {isIthalat && (
          <Field label="Gönderici" htmlFor="nr-gonderici" required hint={gondericiHint}>
            <Select
              id="nr-gonderici"
              value={gondericiNo}
              onChange={(e) => setGondericiNo(e.target.value)}
              disabled={!selectedCustId || gondericiLoading || gondericiler.length === 0}
            >
              <option value="">{gondericiPlaceholder}</option>
              {gondericiler.map((g) => (
                <option key={g.gondericiNo} value={String(g.gondericiNo)}>
                  {g.label}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Field label="MT" htmlFor="nr-mt">
            <Input
              id="nr-mt"
              value={assignedMt?.name ?? ''}
              placeholder={selectedCustId ? (noMtAssigned ? 'Atanmamış' : '—') : '— Müşteri seç —'}
              readOnly
              disabled
              className="cursor-default select-none"
            />
          </Field>
          <Field label="MT Yöneticisi" htmlFor="nr-mt-mgr">
            <Input
              id="nr-mt-mgr"
              value={assignedMtMgr?.name ?? ''}
              placeholder={selectedCustId ? '—' : '— Müşteri seç —'}
              readOnly
              disabled
              className="cursor-default select-none"
            />
          </Field>
        </div>

        {noMtAssigned && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg border text-[12px]" style={{ background: 'var(--warn-tint)', borderColor: '#e8d0a2', color: '#7a5a16' }}>
            <AlertTriangle size={14} strokeWidth={1.75} className="shrink-0 mt-0.5" />
            <span>Bu müşteri için MT ataması yapılmamış</span>
          </div>
        )}

        <Field label="Sorumlu Operatör" htmlFor="nr-sorumlu">
          <Select id="nr-sorumlu" value={assigneeName} onChange={(e) => setAssigneeName(e.target.value)}>
            <option value="">— Seç —</option>
            {operators.map((u) => (
              <option key={u.id} value={u.name}>{u.name}</option>
            ))}
          </Select>
        </Field>

        <Field label="Cut-off" htmlFor="nr-cutoff" hint="Cut-off kuralı bu tarihe kadar hatırlatır. Boşsa sabah 09:00 kuralı çalışır.">
          <Input id="nr-cutoff" type="datetime-local" value={cutoffAt} onChange={(e) => setCutoffAt(e.target.value)} />
        </Field>

        <Field label="Faturalar">
          <UploadBox
            key={open ? 'open' : 'closed'}
            title="Faturaları seç veya sürükle"
            hint="İstediğiniz kadar fatura. Hepsi tek beyannameye yazılır."
            multiple
            accumulate
            accept=".pdf,.xml,.jpg,.jpeg,.png,.xlsx"
            onFiles={setSelectedFiles}
          />
        </Field>

        <Field label="Notlar" htmlFor="nr-notlar">
          <Textarea id="nr-notlar" placeholder="Özel talimat, ek bilgi…" rows={3} />
        </Field>

        <Note variant="info">
          Kaydedilince dosya <strong>Yeni Talep</strong> statüsüyle tabloya eklenir. Seçilen faturaların satırları tek beyannamede art arda yazılır.
        </Note>
      </div>
    </Drawer>
  );
}
