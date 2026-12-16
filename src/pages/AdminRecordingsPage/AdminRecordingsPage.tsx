import { RecordingsScreen } from '../SupervisorRecordingsPage/SupervisorRecordingsPage';

/**
 * Admin «Qo‘ng‘iroq yozuvlari» (admin-yozuvlar, №163): hamma operatorlarning qo'ng'iroqlari, tinglash (audit),
 * yuklab olish (faqat admin, sabab bilan — audit), nizo belgisi va nizoni yopish [taklif], «Yozuv tarixi» va
 * «Saqlash va ruxsat». Ekran nazoratchining «Yozuvlar» sahifasi (FE-11) bilan umumiy.
 */
export default function AdminRecordingsPage() {
  return <RecordingsScreen admin />;
}
