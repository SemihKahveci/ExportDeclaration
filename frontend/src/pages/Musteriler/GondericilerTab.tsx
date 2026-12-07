import type { IthalatGondericiItem } from '../../services/customers';
import { Card, CardHead, CardBody } from '../../components/ui/Card';

interface GondericilerTabProps {
  customerName: string;
  items: IthalatGondericiItem[];
  matched: boolean;
  loading?: boolean;
}

export default function GondericilerTab({
  customerName,
  items,
  matched,
  loading = false,
}: GondericilerTabProps) {
  return (
    <Card>
      <CardHead
        title="Göndericiler"
        sub={
          matched
            ? `Yeni Talep'te ithalat dosyası açılırken bu listeden seçilir · ${items.length} gönderici`
            : 'Bu müşteri ünvanı ithalat gönderici CSV ile eşleşmedi · eşleşme şimdilik ünvana göre'
        }
      />
      <CardBody className="!p-0">
        {loading ? (
          <div className="px-5 py-10 text-[13px] text-muted">Göndericiler yükleniyor…</div>
        ) : items.length === 0 ? (
          <div className="px-5 py-10 text-[13px] text-muted">
            {customerName
              ? 'Bu müşteri için tanımlı gönderici yok. CSV ünvan eşlemesi veya kaynak dosya güncellemesi gerekir.'
              : 'Müşteri seçin.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line bg-surface-2 text-[11px] font-bold uppercase tracking-[.06em] text-muted-2">
                  <th className="px-5 py-2.5 w-[140px]">Gönderici kodu</th>
                  <th className="px-5 py-2.5">Gönderici adı</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.gondericiNo} className="border-b border-line last:border-b-0 hover:bg-surface-2/50">
                    <td className="px-5 py-3 text-[13px] font-semibold text-text-strong tabular-nums">
                      {row.gondericiNo}
                    </td>
                    <td className="px-5 py-3 text-[13px] text-text">{row.gondericiAdi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
