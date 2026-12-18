/**
 * Kontrakt qo'riqchisi (C5.6).
 *
 * Bu faylda ishlaydigan kod yo'q — faqat kompilyatsiya vaqtidagi tekshiruvlar.
 * Har bir qo'lda yozilgan model tipi backend DTO'siga taqqoslanadi: backendda
 * maydon nomi o'zgarsa yoki maydon o'chirilsa, `tsc` shu yerda yiqiladi va
 * CI qizil bo'ladi.
 *
 * Nega kerak: `check-contract.mjs` faqat endpoint YO'Lini biladi. Endpoint
 * o'z joyida turib, javob ichidagi maydon `ownerId` dan `sellerId` ga
 * o'zgarsa, u sezmaydi — e2e testlar esa mock javoblar ustida ishlagani
 * uchun ular ham yashil qolaveradi. Xato faqat productionda chiqardi.
 *
 * Sxema eskirganda tartib:
 *   npm run api:sync && npm run api:generate
 * So'ng shu fayldagi xatolarni ko'rib chiqish: yo model tipini backendga
 * moslash, yo (agar maydon ataylab frontend tomonida hosil qilinsa) uni
 * quyidagi `Derived*` ro'yxatiga sabab bilan qo'shish.
 */
import type { components } from '../../generated/api-types';
import type { Category } from '../../features/categories/model/categoryTypes';
import type { AuthUser, UpdateAuthProfilePayload } from '../../features/auth/model/authTypes';
import type { ElchiCheckItem, RemittanceDay, RemittanceItem } from '../../features/financeReconciliation/model/reconciliationTypes';
import type { ApiKey, IntegrationStream, JournalRow } from '../../features/affiliateIntegrations/model/integrationTypes';
import type { ElchiTariffInput, FinanceSettingUpdate, PolicyUpdate, SettingState, SettingValue } from '../../features/platformSettings/model/platformSettingsTypes';
import type { Withdrawal as FinanceWithdrawal, WithdrawalApproval, WithdrawalProposed } from '../../features/financeWithdrawals/model/withdrawalTypes';
import type {
  SelfEmployedApplication,
  SelfEmployedApplicationProposed,
  SelfEmployedDetail,
  SelfEmployedDetailProposed,
} from '../../features/selfEmployedReview/model/selfEmployedTypes';
import type { LeadItem, LeadUpsellOffer } from '../../features/operator/model/operatorTypes';
import type { PayoutCard, PayoutCardInfo, PayoutCardSession, SellerBalance, Withdrawal, WithdrawalPage } from '../../features/sellerFinance/model/sellerFinanceTypes';
import type { AppNotification, NotificationsPage } from '../../features/notifications/model/notificationTypes';
import type { GradeInput, ReturnInspection } from '../../features/returns/model/returnTypes';
import type { OperatorPhone, OperatorPhoneInput } from '../../features/staff/model/operatorPhone';

type Schemas = components['schemas'];

/**
 * App tipida bor, lekin backend DTO'sida yo'q maydonlar. Bo'sh bo'lishi shart.
 * Aksi tekshirilmaydi: backend qo'shimcha maydon qaytarsa frontend uni
 * e'tiborsiz qoldiraveradi — bu buzuvchi o'zgarish emas.
 */
type MissingInBackend<App, Dto, Derived extends keyof App = never> = Exclude<
  Exclude<keyof App, Derived>,
  keyof Dto
>;

type ExpectNoDrift<App, Dto, Derived extends keyof App = never> = [
  MissingInBackend<App, Dto, Derived>,
] extends [never]
  ? true
  : {
      XATO: 'Backend DTO da bu maydonlar yo‘q — model tipi eskirgan';
      maydonlar: MissingInBackend<App, Dto, Derived>;
    };

/** `true` dan boshqa hamma narsa kompilyatsiya xatosi beradi. */
type Check<T extends true> = T;

/**
 * `AuthUser.isBlocked` — `AuthUserDto` da yo'q. Foydalanuvchi jadvalida
 * `is_blocked` ustuni bor (identity migratsiyasi), lekin DTO uni oshkor
 * qilmaydi; frontend yo'q bo'lsa `false` deb hisoblaydi.
 */
type AuthUserDerived = 'isBlocked' | AuthUserProposed;

/**
 * FE-15 taklifi (docs/api-taklif/fe-15-admin-foydalanuvchilar.md, §15): `/auth/me` da oxirgi rol o'zgarishi va
 * operator jamoasi — «Rolingiz o‘zgardi» sahifasi uchun; kelmasa qatorlar ko'rsatilmaydi.
 */
type AuthUserProposed = 'roleChange' | 'team';

/**
 * FE-12 taklifi (docs/api-taklif/fe-12-admin-moderatsiya.md, 9-bo'lim): kategoriyaning BAD va «muddat kuzatiladi»
 * belgilari — backend qo'shguncha ixtiyoriy, kelmasa ota kategoriyadan yoki sukut.
 */
type CategoryDerived = 'isBad' | 'expiryTracked';

/**
 * FE-19 taklifi (docs/api-taklif/fe-19-moliya-sverka.md, §2, §5): Elchi sverkasi kunidagi tizim hisobi bo'linishi,
 * qisman/kechikkan sonlari va posilka qatoridagi mahsulot, yetkazish turi, og'irlik — kelmasa kataklar «—».
 */
type RemittanceDayProposed = 'transferAt' | 'systemCollected' | 'systemElchiFee' | 'systemRefusalFee' | 'partialCount' | 'partialRemaining' | 'lateCount' | 'lateAmount' | 'releasedCount';
type RemittanceItemProposed = 'productName' | 'deliveryMode' | 'finishedAt' | 'systemCollected' | 'systemElchiFee' | 'systemRefusalFee' | 'weightGrams' | 'lateDays';

/**
 * FE-28: jurnal qatori postback va CAPI uchun bitta tip — `kind` frontendda qo'yiladi; postback qatorida CAPI maydonlari
 * (`lastError`, `value`) yo'q, `null` bo'ladi. Taklif (docs/api-taklif/fe-28-postback-api.md): kalit nomi, oxirgi 4
 * belgisi va cheklov sanog'i (§6), sir va token saqlangan sana (§7) — kelmasa ko'rsatilmaydi.
 */
type JournalDerived = 'kind';
type PostbackOnlyMissing = JournalDerived | 'lastError' | 'value';
type ApiKeyProposed = 'name' | 'last4' | 'throttledToday' | 'lastThrottledAt';
type IntegrationStreamProposed = 'postbackSecretSetAt' | 'capiTokenSetAt';

/**
 * FE-20 taklifi (docs/api-taklif/fe-20-moliya-yechish.md, §2, §6): pul yechish so'rovidagi sotuvchi ismi, JShShIR
 * maqomi, mavjud balans, karta, «To‘landi» va rad etgan xodim; JShShIR arizasidagi tekshiruvchi ismi va mavjud pul —
 * kelmasa ism JShShIR ro'yxatidan yoki «Sotuvchi #42», qolgani «—».
 */
type WithdrawalApprovalProposed = 'approvedByName' | 'approvedByRole';

/**
 * FE-18 taklifi (docs/api-taklif/fe-18-ombor-qaytganlar.md, §3.1): saralash natijasida brak akti raqami va saralagan
 * omborchi ismi — kelmasa `BA-<ID>` va joriy foydalanuvchi.
 */
type ReturnInspectionProposed = 'defectAct' | 'inspectedByName';

// prettier-ignore
type _Category  = Check<ExpectNoDrift<Category,       Schemas['CategoryTreeDto'], CategoryDerived>>;
// prettier-ignore
type _AuthUser  = Check<ExpectNoDrift<AuthUser,       Schemas['AuthUserDto'], AuthUserDerived>>;
// So'rov tanasi: `UpdateProfileDto` da yo'q maydon (masalan `email`) yuborilmasin.
// prettier-ignore
type _UpdateProfile = Check<ExpectNoDrift<UpdateAuthProfilePayload, Schemas['UpdateProfileDto']>>;
// prettier-ignore
type _RemittanceDay = Check<ExpectNoDrift<RemittanceDay, Schemas['RemittanceDayDto'], RemittanceDayProposed>>;
// prettier-ignore
type _RemittanceItem = Check<ExpectNoDrift<RemittanceItem, Schemas['RemittanceItemDto'], RemittanceItemProposed>>;
// prettier-ignore
type _ElchiCheckItem = Check<ExpectNoDrift<ElchiCheckItem, Schemas['ElchiCheckItemDto'], 'productName'>>;
// prettier-ignore
type _PostbackRow = Check<ExpectNoDrift<JournalRow, Schemas['AffiliatePostbackDto'], PostbackOnlyMissing>>;
// prettier-ignore
type _CapiRow = Check<ExpectNoDrift<JournalRow, Schemas['AffiliateCapiDeliveryDto'], JournalDerived>>;
// prettier-ignore
type _ApiKey = Check<ExpectNoDrift<ApiKey, Schemas['AffiliateApiKeyDto'], ApiKeyProposed>>;
// prettier-ignore
type _IntegrationStream = Check<ExpectNoDrift<IntegrationStream, Schemas['AffiliateStreamDto'], IntegrationStreamProposed>>;
// Moliya ro'yxatidagi so'rov (FE-20) — sotuvchi `Withdrawal` (FE-07) bilan bir DTO, nomi to'qnashmasin.
// prettier-ignore
type _FinanceWithdrawal = Check<ExpectNoDrift<FinanceWithdrawal, Schemas['WithdrawalDto'], WithdrawalProposed>>;
// prettier-ignore
type _WithdrawalApproval = Check<ExpectNoDrift<WithdrawalApproval, Schemas['WithdrawalApprovalDto'], WithdrawalApprovalProposed>>;
// prettier-ignore
type _SelfEmployedApplication = Check<ExpectNoDrift<SelfEmployedApplication, Schemas['SelfEmployedApplicationDto'], SelfEmployedApplicationProposed>>;
// prettier-ignore
type _SelfEmployedDetail = Check<ExpectNoDrift<SelfEmployedDetail, Schemas['SelfEmployedDetailDto'], SelfEmployedDetailProposed>>;
// FE-29 taklifi (docs/api-taklif/fe-29-kop-tovarli-buyurtma.md §3, §4): qator og'irligi va qoldig'i, juftlik toifasi.
// prettier-ignore
type _LeadItem = Check<ExpectNoDrift<LeadItem, Schemas['LeadCardItemDto'], 'weightGrams' | 'available'>>;
// prettier-ignore
type _LeadUpsellOffer = Check<ExpectNoDrift<LeadUpsellOffer, Schemas['LeadUpsellOfferDto'], 'category'>>;
// FE-07: sotuvchi balansi, pul yechish so'rovlari (BE-23) va to'lov kartasi (BE-32).
// prettier-ignore
type _SellerBalance = Check<ExpectNoDrift<SellerBalance, Schemas['AffiliateBalanceDto']>>;
// prettier-ignore
type _Withdrawal = Check<ExpectNoDrift<Withdrawal, Schemas['WithdrawalDto']>>;
// prettier-ignore
type _WithdrawalPage = Check<ExpectNoDrift<WithdrawalPage, Schemas['WithdrawalPageDto']>>;
// prettier-ignore
type _PayoutCardInfo = Check<ExpectNoDrift<PayoutCardInfo, Schemas['PayoutCardInfoDto']>>;
// prettier-ignore
type _PayoutCard = Check<ExpectNoDrift<PayoutCard, Schemas['PayoutCardDto']>>;
// prettier-ignore
type _PayoutCardSession = Check<ExpectNoDrift<PayoutCardSession, Schemas['PayoutCardSessionDto']>>;
// FE-30 (BE-47): kabinet xabari va sahifasi. `data` ichidagi taklif maydonlari (fe-30 §1–§3) — DTO da `Record`.
// prettier-ignore
type _Notification = Check<ExpectNoDrift<AppNotification, Schemas['NotificationDto']>>;
// prettier-ignore
type _NotificationsPage = Check<ExpectNoDrift<NotificationsPage, Schemas['NotificationsPageDto']>>;
// So'rov tanasi: `orderId` — yo'l parametri (`/warehouse/returns/{orderId}/grade`), tanada yuborilmaydi.
// prettier-ignore
type _GradeReturn = Check<ExpectNoDrift<GradeInput, Schemas['GradeReturnDto'], 'orderId'>>;
// prettier-ignore
type _ReturnInspection = Check<ExpectNoDrift<ReturnInspection, Schemas['ReturnInspectionDto'], ReturnInspectionProposed>>;
// FE-105: operator telefoni (`GET|PUT /admin/operators/{id}/phone`); so'rov tanasida `id` — yo'l parametri.
// prettier-ignore
type _OperatorPhone = Check<ExpectNoDrift<OperatorPhone, Schemas['OperatorPhoneDto']>>;
// prettier-ignore
type _OperatorPhoneInput = Check<ExpectNoDrift<OperatorPhoneInput, Schemas['SetOperatorPhoneDto']>>;

/**
 * FE-14 taklifi (docs/api-taklif/fe-14-sozlamalar.md): narx sozlamasini kelajak vaqtga saqlash (`effectiveFrom`, §1);
 * sozlama qiymatida ism, izoh va kiritilgan vaqt (§4) — kelmasa tarix audit jurnalidan olinadi.
 */
type PolicyUpdateProposed = 'effectiveFrom';
type SettingValueProposed = 'changedByName' | 'comment' | 'createdAt';
// prettier-ignore
type _PolicyUpdate = Check<ExpectNoDrift<PolicyUpdate, Schemas['PricePolicyDto'], PolicyUpdateProposed>>;
// prettier-ignore
type _ElchiTariffInput = Check<ExpectNoDrift<ElchiTariffInput, Schemas['ElchiTariffDto']>>;
// prettier-ignore
type _FinanceSettingUpdate = Check<ExpectNoDrift<FinanceSettingUpdate, Schemas['UpdateFinanceSettingDto']>>;
// prettier-ignore
type _SettingValue = Check<ExpectNoDrift<SettingValue, Schemas['FinanceSettingValueDto'], SettingValueProposed>>;
// prettier-ignore
type _SettingState = Check<ExpectNoDrift<SettingState, Schemas['FinanceSettingStateDto']>>;

/**
 * Faqat tipdan iborat fayl modul bo'lib qolishi va yuqoridagi tekshiruvlar
 * "ishlatilmagan" deb hisoblanmasligi uchun. Union emas, tuple: hammasi
 * `true` ga aylangani uchun union takrorlanuvchi bo'lib qolardi.
 */
export type ContractGuarded = [
  _Category,
  _AuthUser,
  _UpdateProfile,
  _RemittanceDay,
  _RemittanceItem,
  _ElchiCheckItem,
  _PostbackRow,
  _CapiRow,
  _ApiKey,
  _IntegrationStream,
  _PolicyUpdate,
  _ElchiTariffInput,
  _FinanceSettingUpdate,
  _SettingValue,
  _SettingState,
  _FinanceWithdrawal,
  _WithdrawalApproval,
  _SelfEmployedApplication,
  _SelfEmployedDetail,
  _LeadItem,
  _LeadUpsellOffer,
  _SellerBalance,
  _Withdrawal,
  _WithdrawalPage,
  _PayoutCardInfo,
  _PayoutCard,
  _PayoutCardSession,
  _Notification,
  _NotificationsPage,
  _GradeReturn,
  _ReturnInspection,
  _OperatorPhone,
  _OperatorPhoneInput,
];
