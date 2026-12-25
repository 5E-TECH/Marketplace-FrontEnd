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
import type { components, operations } from '../../generated/api-types';
import type { SellersServerParams, StreamResumeBody, StreamStopBody, StreamsServerParams } from '../../features/adminSellers/api/sellersApi';
import type { BlockUserBody } from '../../features/staff/api/staffApi';
import type { Category } from '../../features/categories/model/categoryTypes';
import type { AuthUser, UpdateAuthProfilePayload } from '../../features/auth/model/authTypes';
import type {
  AwaitingDay,
  ElchiCheckItem,
  LateSummary,
  RemittanceDay,
  RemittanceItem,
  RemittanceItemPage,
} from '../../features/financeReconciliation/model/reconciliationTypes';
import type { ApiKey, IntegrationStream, JournalRow } from '../../features/affiliateIntegrations/model/integrationTypes';
import type {
  ElchiTariffInput,
  FinanceSettingUpdate,
  LeadSettingCancel,
  LeadSettingState,
  LeadSettingUpdate,
  PolicyUpdate,
  SettingState,
  SettingValue,
} from '../../features/platformSettings/model/platformSettingsTypes';
import type { Withdrawal as FinanceWithdrawal, WithdrawalApproval, WithdrawalProposed } from '../../features/financeWithdrawals/model/withdrawalTypes';
import type {
  SelfEmployedApplication,
  SelfEmployedApplicationProposed,
  SelfEmployedDetail,
  SelfEmployedDetailProposed,
} from '../../features/selfEmployedReview/model/selfEmployedTypes';
import type { LeadCard, LeadItem, LeadResultAccepted, LeadUpsellOffer, OperatorStateInfo } from '../../features/operator/model/operatorTypes';
import type {
  CreateShiftBody,
  Shift,
  ShiftDay,
  ShiftReport,
  ShiftSummary,
  UpdateShiftBody,
} from '../../features/shifts/model/shiftTypes';
import type {
  AccountDiff,
  AccountTotals,
  AccountTypeTotal,
  AccountVerification,
  AccountsOverview,
  AgeBucket,
  BalanceCheck,
  ElchiAccount,
  ElchiAwaiting,
  ElchiBalance,
  ElchiBalanceLine,
  ElchiLedgerBridge,
  ElchiParcel,
  ElchiParcelsPage,
  ElchiTransfers,
  EntriesPage,
  FinanceAccount,
  LedgerEntry,
} from '../../features/financeAccounts/model/accountTypes';
import type { OperatorBonusReport, OperatorBonusRow } from '../../features/financeBonus/model/bonusTypes';
import type { PayoutCard, PayoutCardInfo, PayoutCardSession, SellerBalance, Withdrawal, WithdrawalPage } from '../../features/sellerFinance/model/sellerFinanceTypes';
import type { AppNotification, NotificationsPage } from '../../features/notifications/model/notificationTypes';
import type {
  GradeInput, HandoverInput, ReturnInspection, WholesalerAct, WholesalerBoard, WholesalerGroup, WholesalerLine as WholesalerReturnLine,
  WholesalerSignedScan, WholesalerUpcoming,
} from '../../features/returns/model/returnTypes';
import type { CabinetDocument, ProductReturn, ProductReturns, ProductSales, StockLot, WholesalerProfile } from '../../features/wholesalerCabinet/model/cabinetTypes';
import type {
  LotReturnRequest,
  LotReturnRequestResult,
  StockDefect,
  StockDefects,
  StockInProgress,
  StockMovement,
  StockMovementPage,
  StockReturnAct,
} from '../../features/wholesalerCabinet/model/stockTypes';
import type { BankChangeInput, BankChangeView, CodeChallenge, RequisitesChangeInput, RequisitesChangeView } from '../../features/wholesalerCabinet/model/profileTypes';
import type {
  OrderCounts,
  ReturnCounts,
  WholesalerOrderPage,
  WholesalerOrderRow,
  WholesalerReturnAct,
  WholesalerReturnRow,
  WholesalerReturnSorting,
  WholesalerReturnsPage,
} from '../../features/wholesalerCabinet/model/orderTypes';
import type { confirmPhoneChange, requestPhoneChange } from '../../features/wholesalerCabinet/api/profileApi';
import type { ShipmentDispute, ShipmentDisputeAnswer } from '../../features/wholesalerCabinet/api/shipmentCardApi';
import type { BankChangeRequest, Wholesaler, WholesalerCabinet } from '../../features/wholesalers/model/wholesalerTypes';
import type { reviewBankChange, reviewWholesaler, WholesalerPatch } from '../../features/wholesalers/api/wholesalersApi';
import type { OperatorPhone, OperatorPhoneInput } from '../../features/staff/model/operatorPhone';
import type { wholesalerBody } from '../../features/wholesalers/lib/wholesalerRules';
import type { createProductBody } from '../../features/adminProducts/api/adminProductsApi';
import type { ProductBody } from '../../features/adminProducts/model/productForm';
import type { ElchiRefreshResult, ElchiResendResult, GeoSyncResult } from '../../features/adminIntegrations/model/integrationTypes';
import type {
  QualityRules,
  SellerHeldFee,
  SellerHeldFees,
  SellerMeasure,
  SellerMeasuresPage,
  SellerOverview,
  SellerSanction,
  SellerStreamQuality,
} from '../../features/sellerQuality/model/sellerQualityTypes';
import type { RatingDay, RatingRules, SellerQuality } from '../../features/sellerRating/model/ratingTypes';
import type {
  FraudSettingCancelResult,
  FraudSettingKey,
  FraudSettingSetResult,
  FraudSettingState,
  FraudSettingUpdate,
  FraudSettingValue,
} from '../../features/fraudSettings/model/fraudSettingsTypes';
import type { ApproveProductBody } from '../../features/adminProducts/api/adminProductsApi';
import type {
  BannedCreateBody,
  BannedItem,
  BannedUpdateBody,
  CheckCreateBody,
  CheckItem,
  CheckUpdateBody,
  ListDeleteBody,
  ListDeleted,
  SellerAdRules,
} from '../../features/moderationRules/model/moderationRulesTypes';
import type { ProductBannedMark } from '../../features/moderationRules/lib/moderationRules';
import type { BlacklistEntry, BlacklistPage, BlacklistQuery, BlacklistRelease, BlacklistReleaseBody } from '../../features/adminFraud/model/blacklistTypes';
import type { LegalDocument } from '../../features/sellerAuth/api/sellerAuthApi';
import type { CellCreateBody, CellUpdatePayload, MoveSkuPayload, SkuLabelSize } from '../../features/skuCells/model/skuCellsTypes';
import type {
  ProblemCounts,
  ProblemCustomer,
  ProblemOrder,
  ProblemOrderHistory,
  ProblemOrdersPage,
  ProblemResolution,
  ProblemSignal,
  ProblemSignalRow,
  ResolveProblemInput,
} from '../../features/problemOrders/model/problemOrderTypes';
import type { PublishLegalInput } from '../../features/legalDocuments/model/legalTypes';
import type {
  AnalyticsRegion,
  AnalyticsRejectReason,
  AnalyticsRejects,
  AnalyticsTotal,
  AnalyticsWeek,
  StaleLot,
  StaleLotReturnRequest,
  StaleLots,
  WholesalerAnalytics,
} from '../../features/wholesalerCabinet/model/analyticsTypes';
import type {
  CreateDeliveryTestInput,
  DeliveryTest,
  DeliveryTestArm,
  DeliveryTestComparison,
  DeliveryTestDifference,
  DeliveryTestReport,
} from '../../features/deliveryTests/model/deliveryTestTypes';
import type { ElchiForecast, ForecastDay, ForecastDispatch, ForecastDispatchPage, ForecastRegion } from '../../features/elchiForecast/model/forecastTypes';
import type {
  AcademyAnswer,
  AcademyAttemptResult,
  AcademyBadge,
  AcademyCourse,
  AcademyCourseSummary,
  AcademyLesson,
  AcademyLessonViewed,
  AcademyProgress,
  AcademyQuestion,
  SubmitAcademyTestBody,
} from '../../features/sellerAcademy/model/academyTypes';
import type { TelegramConnection, TelegramLink, TelegramTopic, TelegramTopicKey, UpdateTelegramTopicBody } from '../../features/telegramBot/model/telegramTypes';
import type {
  AcademyDeleted,
  AcademyVideoUploadBody,
  AcademyVideoUploadPolicy,
  AdminAcademyCourse,
  AdminAcademyCourseSummary,
  AdminAcademyLesson,
  AdminAcademyQuestion,
  CreateAcademyCourseBody,
  CreateAcademyLessonBody,
  CreateAcademyQuestionBody,
  SetAcademyCourseStatusBody,
  UpdateAcademyCourseBody,
  UpdateAcademyLessonBody,
  UpdateAcademyQuestionBody,
} from '../../features/adminAcademy/model/adminAcademyTypes';
import type {
  CollectionProduct,
  CreateBannerBody,
  CreateCollectionBody,
  DeletedContent,
  ReorderBody,
  SiteBanner,
  SiteCollection,
  UpdateBannerBody,
  UpdateCollectionBody,
  UploadedImage,
} from '../../features/siteContent/model/siteContentTypes';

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
 * Qiymat turi ham mos: backend qiymati (`Dto`) model tipiga sig'adi — masalan backend `null` qaytara olsa, model tipi
 * ham `null` ni qabul qiladi; so'rovda — frontend yuboradigan qiymat backend qabul qiladiganlar ichida.
 */
type ExpectAssignable<From, To> = [From] extends [To]
  ? true
  : { XATO: 'Qiymat turi mos emas — model tipi backend DTO sidan tor yoki keng'; qiymat: From; kutilgan: To };

type ItemDtoNull<K extends keyof Schemas['RemittanceItemDto']> = Schemas['RemittanceItemDto'][K];

/**
 * `AuthUser` — `/auth/me` va `PATCH /auth/profile` javobi (`CurrentUserDto`; `isBlocked` va BE-140 `mustChangePassword`
 * shu yerda). FE-15 taklifi (docs/api-taklif/fe-15-admin-foydalanuvchilar.md, §15): oxirgi rol o'zgarishi va operator
 * jamoasi — «Rolingiz o‘zgardi» sahifasi uchun; kelmasa qatorlar ko'rsatilmaydi. FE-57 taklifi
 * (docs/api-taklif/fe-57-yatt-operator.md, §1): `operatorKind` — YaTT operator; kelmasa shtatdagi operator.
 */
type AuthUserProposed = 'roleChange' | 'team' | 'operatorKind';

/**
 * FE-12 taklifi (docs/api-taklif/fe-12-admin-moderatsiya.md, 9-bo'lim): kategoriyaning BAD va «muddat kuzatiladi»
 * belgilari — backend qo'shguncha ixtiyoriy, kelmasa ota kategoriyadan yoki sukut.
 */
type CategoryDerived = 'isBad' | 'expiryTracked';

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

/**
 * FE-41 taklifi (docs/api-taklif/fe-41-optovik-buyurtmalar.md, §4): brak rasmlari — kelmasa oynada «rasmlarni server
 * hali bermaydi».
 */
type StockDefectProposed = 'photos';

// prettier-ignore
type _Category  = Check<ExpectNoDrift<Category,       Schemas['CategoryTreeDto'], CategoryDerived>>;
// prettier-ignore
type _AuthUser  = Check<ExpectNoDrift<AuthUser,       Schemas['CurrentUserDto'], AuthUserProposed>>;
// So'rov tanasi: `UpdateProfileDto` da yo'q maydon (masalan `email`) yuborilmasin.
// prettier-ignore
type _UpdateProfile = Check<ExpectNoDrift<UpdateAuthProfilePayload, Schemas['UpdateProfileDto']>>;
// FE-19 (BE-46, backend dev be908a7): sverka kuni, posilka, kutilayotgan kun, kechikkanlar — taklif istisnolarisiz.
// prettier-ignore
type _RemittanceDay = Check<ExpectNoDrift<RemittanceDay, Schemas['RemittanceDayDto']>>;
// prettier-ignore
type _RemittanceItem = Check<ExpectNoDrift<RemittanceItem, Schemas['RemittanceItemDto']>>;
// prettier-ignore
type _RemittanceItemPage = Check<ExpectNoDrift<RemittanceItemPage, Schemas['RemittanceItemPageDto']>>;
// prettier-ignore
type _AwaitingDay = Check<ExpectNoDrift<AwaitingDay, Schemas['AwaitingDayDto']>>;
// prettier-ignore
type _LateSummary = Check<ExpectNoDrift<LateSummary, Schemas['LateSummaryDto']>>;
// prettier-ignore
type _ElchiCheckItem = Check<ExpectNoDrift<ElchiCheckItem, Schemas['ElchiCheckItemDto']>>;
// `null` bo'la oladigan maydonlar (`elchiStatus`, `receivedAt`, kutilayotgan kunning `collected`/`elchiFee`) model tipida
// ham `null` qabul qiladi — UI «—» chizishga majbur (tor tip backend `null` ini yashirib qo'ymasin).
// prettier-ignore
type _NullableRecon = Check<ExpectAssignable<
  [ItemDtoNull<'elchiStatus'>, ItemDtoNull<'receivedAt'>, Schemas['AwaitingDayDto']['collected'], Schemas['AwaitingDayDto']['elchiFee']],
  [RemittanceItem['elchiStatus'], RemittanceItem['receivedAt'], AwaitingDay['collected'], AwaitingDay['elchiFee']]
>>;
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
// FE-106: kartadagi to'liq raqam (`phone`) — BE-139 da bor; holatdagi telefoniyasiz rejim belgisi — taklif
// (docs/api-taklif/fe-106-operator-toliq-raqam.md §1).
// prettier-ignore
type _LeadCard = Check<ExpectNoDrift<LeadCard, Schemas['LeadCardDto'], 'streamCode' | 'linkedLeads'>>;
// prettier-ignore
type _LeadCardPhone = Check<ExpectAssignable<Schemas['LeadCardDto']['phone'], LeadCard['phone']>>;
// FE-108 taklifi (docs/api-taklif/fe-108-boglangan-ariza-takror.md, BE-141): natija javobida «Takror» bilan yopilganlar.
// prettier-ignore
type _LeadResultAccepted = Check<ExpectNoDrift<LeadResultAccepted, Schemas['LeadResultAcceptedDto'], 'stockAvailable' | 'closedAsDuplicate'>>;
// «Oldingi lidlar» (BE-141 10-qoida: sana, tovar, natija, rad sababi) — mavjud `LeadPreviousDto`, taklifsiz.
// prettier-ignore
type _LeadPrevious = Check<ExpectNoDrift<LeadCard['previousLeads'][number], Schemas['LeadPreviousDto']>>;
// prettier-ignore
type _OperatorState = Check<ExpectNoDrift<OperatorStateInfo, Schemas['OperatorStateDto'], 'phoneReveal'>>;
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
// FE-38 (BE-57): optovikka topshirish — qator, akt, imzoli skan, ekran; topshirish tanasida `id` — yo'l parametri.
// prettier-ignore
type _WholesalerReturnLine = Check<ExpectNoDrift<WholesalerReturnLine, Schemas['WholesalerReturnLineDto']>>;
// prettier-ignore
type _WholesalerReturnLineSource = Check<ExpectAssignable<Schemas['WholesalerReturnLineDto']['source'], WholesalerReturnLine['source']>>;
// prettier-ignore
type _WarehouseOtAct = Check<ExpectNoDrift<WholesalerAct, Schemas['WholesalerReturnActDto']>>;
// prettier-ignore
type _WarehouseOtActStatus = Check<ExpectAssignable<Schemas['WholesalerReturnActDto']['status'], WholesalerAct['status']>>;
// prettier-ignore
type _WholesalerSignedScan = Check<ExpectNoDrift<WholesalerSignedScan, Schemas['WholesalerReturnSignedScanDto']>>;
// prettier-ignore
type _WholesalerReturnGroup = Check<ExpectNoDrift<WholesalerGroup, Schemas['WholesalerReturnReadyGroupDto']>>;
// prettier-ignore
type _WholesalerReturnUpcoming = Check<ExpectNoDrift<WholesalerUpcoming, Schemas['WholesalerReturnUpcomingDto']>>;
// prettier-ignore
type _WholesalerReturnBoard = Check<ExpectNoDrift<WholesalerBoard, Schemas['WholesalerReturnBoardDto']>>;
// prettier-ignore
type _WholesalerHandover = Check<ExpectNoDrift<HandoverInput, Schemas['WholesalerReturnActHandoverDto'], 'id'>>;
// FE-105: operator telefoni (`GET|PUT /admin/operators/{id}/phone`); so'rov tanasida `id` — yo'l parametri.
// prettier-ignore
type _OperatorPhone = Check<ExpectNoDrift<OperatorPhone, Schemas['OperatorPhoneDto']>>;
// prettier-ignore
type _OperatorPhoneInput = Check<ExpectNoDrift<OperatorPhoneInput, Schemas['SetOperatorPhoneDto']>>;

/**
 * FE-14 (backend b0e9ab7): global narx sozlamasi `GlobalPricePolicyDto` (izoh majburiy, `effectiveFrom` — BE-25), Elchi
 * tarifi (izoh majburiy), lid qoidalari (BE-48). Moliya sozlamasi qiymatida ism, izoh va kiritilgan vaqt yo'q — tarix
 * audit jurnalidan olinadi (lid qoidalarida bor).
 */
type SettingValueProposed = 'changedByName' | 'comment' | 'createdAt';
// prettier-ignore
type _PolicyUpdate = Check<ExpectNoDrift<PolicyUpdate, Schemas['GlobalPricePolicyDto']>>;
// prettier-ignore
type _PolicyUpdateComment = Check<ExpectAssignable<PolicyUpdate['comment'], Schemas['GlobalPricePolicyDto']['comment']>>;
// prettier-ignore
type _ElchiTariffInput = Check<ExpectNoDrift<ElchiTariffInput, Schemas['ElchiTariffDto']>>;
// prettier-ignore
type _ElchiTariffComment = Check<ExpectAssignable<ElchiTariffInput['comment'], Schemas['ElchiTariffDto']['comment']>>;
// prettier-ignore
type _LeadSettingState = Check<ExpectNoDrift<LeadSettingState, Schemas['LeadRuleSettingStateDto']>>;
// prettier-ignore
type _LeadSettingValue = Check<ExpectNoDrift<SettingValue, Schemas['LeadRuleSettingValueDto']>>;
// prettier-ignore
type _LeadSettingUpdate = Check<ExpectNoDrift<LeadSettingUpdate, Schemas['UpdateLeadRuleSettingDto']>>;
// prettier-ignore
type _LeadSettingCancel = Check<ExpectNoDrift<LeadSettingCancel, Schemas['CancelLeadRuleSettingDto']>>;
// prettier-ignore
type _FinanceSettingUpdate = Check<ExpectNoDrift<FinanceSettingUpdate, Schemas['UpdateFinanceSettingDto']>>;
// prettier-ignore
type _SettingValue = Check<ExpectNoDrift<SettingValue, Schemas['FinanceSettingValueDto'], SettingValueProposed>>;
// prettier-ignore
type _SettingState = Check<ExpectNoDrift<SettingState, Schemas['FinanceSettingStateDto']>>;

/**
 * FE-23 / FE-25 (BE-25, backend dev be908a7): optovik kabineti — partiyalar, harakatlar, brak, jarayondagi tovar,
 * partiyani qaytarib olish, mahsulot sotuvi va qaytganlari, akt e'tirozi, profil o'zgarishi so'rovlari; admin kartasi —
 * optovik yozuvi, kabinet va bank so'rovi. Ilgari taklif edi (contract/pending-endpoints.json), endi backend sxemasida.
 */
/** Admin kartasining taklif maydonlari (docs/api-taklif/fe-25-admin-optovik.md §1, §3): kim kiritgani, yig'ma raqamlar, shartnoma skani. */
type WholesalerProposed = 'createdBy' | 'stats' | 'contractFile';
// prettier-ignore
type _WholesalerProfile = Check<ExpectNoDrift<WholesalerProfile, Schemas['WholesalerProfileDto']>>;
// prettier-ignore
type _CabinetDocument = Check<ExpectNoDrift<CabinetDocument, Schemas['WholesalerDocumentDto']>>;
// prettier-ignore
type _StockLot = Check<ExpectNoDrift<StockLot, Schemas['WholesalerStockLotDto']>>;
// prettier-ignore
type _StockMovement = Check<ExpectNoDrift<StockMovement, Schemas['WholesalerStockMovementDto']>>;
// prettier-ignore
type _StockMovementSource = Check<ExpectNoDrift<StockMovement['source'], Schemas['WholesalerMovementSourceDto']>>;
// prettier-ignore
type _StockMovementAct = Check<ExpectNoDrift<NonNullable<StockMovement['act']>, Schemas['WholesalerMovementActDto']>>;
// prettier-ignore
type _StockMovementPage = Check<ExpectNoDrift<StockMovementPage, Schemas['WholesalerStockMovementsDto']>>;
// prettier-ignore
type _StockHandover = Check<ExpectNoDrift<NonNullable<StockMovementPage['handover']>, Schemas['WholesalerStockHandoverDto']>>;
// prettier-ignore
type _StockHandoverLast = Check<ExpectNoDrift<NonNullable<NonNullable<StockMovementPage['handover']>['last']>, Schemas['WholesalerHandoverLastDto']>>;
// prettier-ignore
type _StockDefect = Check<ExpectNoDrift<StockDefect, Schemas['WholesalerStockDefectDto'], StockDefectProposed>>;
// prettier-ignore
type _StockDefectAct = Check<ExpectNoDrift<NonNullable<StockDefect['act']>, Schemas['WholesalerStockActRefDto']>>;
// prettier-ignore
type _StockDefects = Check<ExpectNoDrift<StockDefects, Schemas['WholesalerStockDefectsDto']>>;
// prettier-ignore
type _StockReturnAct = Check<ExpectNoDrift<StockReturnAct, Schemas['WholesalerStockReturnActDto']>>;
// prettier-ignore
type _StockInProgress = Check<ExpectNoDrift<StockInProgress, Schemas['WholesalerStockInProgressDto']>>;
// prettier-ignore
type _StockReturning = Check<ExpectNoDrift<StockInProgress['returning'][number], Schemas['WholesalerStockReturningDto']>>;
// prettier-ignore
type _StockReceiving = Check<ExpectNoDrift<StockInProgress['receiving'][number], Schemas['WholesalerStockReceivingDto']>>;
// prettier-ignore
type _StockReserved = Check<ExpectNoDrift<StockInProgress['reservedOrders'][number], Schemas['WholesalerStockReservedOrdersDto']>>;
// So'rov tanasi: `lotId` — yo'l parametri (`/wholesaler/stock/lots/{id}/return-request`), tanada yuborilmaydi.
// prettier-ignore
type _LotReturnRequest = Check<ExpectNoDrift<LotReturnRequest, Schemas['WholesalerLotReturnRequestDto'], 'lotId'>>;
// prettier-ignore
type _LotReturnRequestResult = Check<ExpectNoDrift<LotReturnRequestResult, Schemas['WholesalerLotReturnRequestResultDto']>>;
// prettier-ignore
type _ProductSales = Check<ExpectNoDrift<ProductSales, Schemas['WholesalerProductSalesDto']>>;
// prettier-ignore
type _ProductSalesCredited = Check<ExpectNoDrift<ProductSales['credited'], Schemas['WholesalerSalesCreditedDto']>>;
// prettier-ignore
type _ProductReturns = Check<ExpectNoDrift<ProductReturns, Schemas['WholesalerProductReturnsDto']>>;
// prettier-ignore
type _ProductReturn = Check<ExpectNoDrift<ProductReturn, Schemas['WholesalerProductReturnDto']>>;
// FE-41 (BE-61, backend b0e9ab7): «Buyurtmalar» qatori va sahifasi, «Qaytganlar» qatori, saralash natijasi, OT-akt —
// taklif istisnolarisiz; qiymat turlari ham (holat, tur, bosqich, null) backend bilan bir xil.
// prettier-ignore
type _WholesalerOrderRow = Check<ExpectNoDrift<WholesalerOrderRow, Schemas['WholesalerOrderRowDto']>>;
// prettier-ignore
type _WholesalerOrderRowValues = Check<ExpectAssignable<Schemas['WholesalerOrderRowDto'], WholesalerOrderRow>>;
// prettier-ignore
type _WholesalerOrderPage = Check<ExpectNoDrift<WholesalerOrderPage, Schemas['WholesalerOrdersPageDto']>>;
// prettier-ignore
type _WholesalerOrderCounts = Check<ExpectAssignable<Schemas['WholesalerOrderCountsDto'], OrderCounts>>;
// prettier-ignore
type _WholesalerReturnRow = Check<ExpectNoDrift<WholesalerReturnRow, Schemas['WholesalerReturnRowDto']>>;
// prettier-ignore
type _WholesalerReturnRowValues = Check<ExpectAssignable<Schemas['WholesalerReturnRowDto'], WholesalerReturnRow>>;
// prettier-ignore
type _WholesalerReturnSorting = Check<ExpectNoDrift<WholesalerReturnSorting, Schemas['WholesalerReturnSortingDto']>>;
// prettier-ignore
type _WholesalerReturnAct = Check<ExpectNoDrift<WholesalerReturnAct, Schemas['WholesalerCabinetReturnActDto']>>;
// prettier-ignore
type _WholesalerReturnActValues = Check<ExpectAssignable<Schemas['WholesalerCabinetReturnActDto'], WholesalerReturnAct>>;
// prettier-ignore
type _WholesalerReturnsPage = Check<ExpectNoDrift<WholesalerReturnsPage, Schemas['WholesalerReturnsPageDto']>>;
// prettier-ignore
type _WholesalerReturnCounts = Check<ExpectAssignable<Schemas['WholesalerReturnCountsDto'], ReturnCounts>>;
// prettier-ignore
type _ShipmentDispute = Check<ExpectNoDrift<ShipmentDispute, Schemas['ShipmentDisputeDto']>>;
// prettier-ignore
type _ShipmentDisputeAnswer = Check<ExpectNoDrift<ShipmentDisputeAnswer, Schemas['ShipmentDisputeAnswerDto']>>;
// prettier-ignore
type _RequisitesChangeInput = Check<ExpectNoDrift<RequisitesChangeInput, Schemas['WholesalerRequisitesChangeDto']>>;
// prettier-ignore
type _RequisitesChangeView = Check<ExpectNoDrift<RequisitesChangeView, Schemas['WholesalerRequisitesChangeViewDto']>>;
// prettier-ignore
type _BankChangeInput = Check<ExpectNoDrift<BankChangeInput, Schemas['WholesalerBankChangeDto']>>;
// prettier-ignore
type _BankChangeView = Check<ExpectNoDrift<BankChangeView, Schemas['WholesalerBankChangeViewDto']>>;
// prettier-ignore
type _CodeChallenge = Check<ExpectNoDrift<CodeChallenge, Schemas['WholesalerChangeChallengeDto']>>;
// prettier-ignore
type _PhoneChangeInput = Check<ExpectNoDrift<Parameters<typeof requestPhoneChange>[0], Schemas['WholesalerPhoneChangeDto']>>;
// So'rov tanasi faqat `code`; `requestId` — yo'l parametri.
// prettier-ignore
type _PhoneChangeConfirm = Check<ExpectNoDrift<Parameters<typeof confirmPhoneChange>[0], Schemas['WholesalerChangeCodeDto'], 'requestId'>>;
// prettier-ignore
type _PhoneChangeResult = Check<ExpectNoDrift<Awaited<ReturnType<typeof confirmPhoneChange>>, Schemas['WholesalerPhoneChangeResultDto']>>;
// prettier-ignore
type _Wholesaler = Check<ExpectNoDrift<Wholesaler, Schemas['WholesalerDto'], WholesalerProposed>>;
// prettier-ignore
type _WholesalerCabinet = Check<ExpectNoDrift<WholesalerCabinet, Schemas['WholesalerCabinetDto']>>;
// prettier-ignore
type _BankChangeRequest = Check<ExpectNoDrift<BankChangeRequest, Schemas['WholesalerBankChangeViewDto']>>;
// So'rov qiymatlari: frontend yuboradigan qaror backend qabul qiladiganlar ichida (`REQUEST_DOCUMENTS` — UI da hali yo'q).
// prettier-ignore
type _ReviewDecisions = Check<ExpectAssignable<
  [Parameters<typeof reviewWholesaler>[0]['decision'], Parameters<typeof reviewBankChange>[0]['decision']],
  [Schemas['ReviewWholesalerDto']['decision'], Schemas['ReviewWholesalerChangeDto']['decision']]
>>;

// FE-37 (admin integratsiyalar): viloyatlarni sinxronlash va buyurtma posilkasi amallari — maydon va qiymat turlari.
// prettier-ignore
type _GeoSync = Check<ExpectNoDrift<GeoSyncResult, Schemas['GeoSyncResultDto']>>;
// prettier-ignore
type _ElchiRefresh = Check<ExpectNoDrift<ElchiRefreshResult, Schemas['ElchiRefreshDto']>>;
// prettier-ignore
type _ElchiRefreshValues = Check<ExpectAssignable<Schemas['ElchiRefreshDto'], ElchiRefreshResult>>;
// prettier-ignore
type _ElchiResend = Check<ExpectNoDrift<ElchiResendResult, Schemas['ElchiResendDto']>>;

/**
 * FE-35 (BE-55): so'rov parametrlari va tanalari — faqat backend qabul qiladiganlar (`forbidNonWhitelisted`: ortiqcha
 * parametr yoki maydon — 400). Saralash, JShShIR filtri, sahifalar davri va qidiruvi — taklif, yuborilmaydi.
 */
type QueryOf<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;
type _SellersQuery = Check<ExpectNoDrift<SellersServerParams, QueryOf<'AdminSellersController_list'>>>;
type _SellersQueryValues = Check<ExpectAssignable<SellersServerParams, QueryOf<'AdminSellersController_list'>>>;
type _StreamsQuery = Check<ExpectNoDrift<StreamsServerParams, QueryOf<'AdminStreamsController_list'>>>;
type _StreamsQueryValues = Check<ExpectAssignable<StreamsServerParams, QueryOf<'AdminStreamsController_list'>>>;
type _StreamStopBody = Check<ExpectNoDrift<StreamStopBody, Schemas['AdminStreamStopBodyDto']>>;
type _StreamResumeBody = Check<ExpectNoDrift<StreamResumeBody, Schemas['AdminStreamResumeBodyDto']>>;
type _StreamResumeValues = Check<ExpectAssignable<StreamResumeBody, Schemas['AdminStreamResumeBodyDto']>>;
type _BlockUserBody = Check<ExpectNoDrift<BlockUserBody, Schemas['AdminUserBlockDto']>>;

/**
 * FE-49 (ofertalar): joriy hujjat va e'lon tanasi — `PublishLegalDocumentDto` (`forbidNonWhitelisted`: ortiqcha maydon
 * 400). Sotuvchi profilidagi `pendingAgreements` swaggerda `string[]`, backend esa `{ type, version }[]` qaytaradi —
 * taklif §6 (docs/api-taklif/fe-49-ofertalar.md); frontend obyektni o'qiydi.
 */
// prettier-ignore
type _LegalDocument = Check<ExpectNoDrift<LegalDocument, Schemas['LegalDocumentDto']>>;
// prettier-ignore
type _LegalDocumentValues = Check<ExpectAssignable<Schemas['LegalDocumentDto'], LegalDocument>>;
// prettier-ignore
type _PublishLegalBody = Check<ExpectNoDrift<PublishLegalInput, Schemas['PublishLegalDocumentDto']>>;
// prettier-ignore
type _PublishLegalValues = Check<ExpectAssignable<PublishLegalInput, Schemas['PublishLegalDocumentDto']>>;

/**
 * FE-25 QA 12-16: so'rov tanalari backend DTO laridan oshmasin (`forbidNonWhitelisted` → 400, keyin qayta so'rov edi):
 * mahsulot yaratish/tahrir — `videos`, `expiryTracked` yo'q (`draft` — taklif §9, ega qarorini kutadi); optovik —
 * `directorName` bilan; to'xtatish — `status` + `reason`.
 */
// prettier-ignore
type _CreateProductBody = Check<ExpectNoDrift<ReturnType<typeof createProductBody>, Schemas['AdminCreateProductDto'], 'draft'>>;
// prettier-ignore
type _UpdateProductBody = Check<ExpectNoDrift<ProductBody, Schemas['AdminUpdateProductDto']>>;
// prettier-ignore
type _CreateWholesalerBody = Check<ExpectNoDrift<ReturnType<typeof wholesalerBody>, Schemas['CreateWholesalerDto']>>;
// prettier-ignore
type _SuspendWholesalerBody = Check<ExpectNoDrift<Extract<WholesalerPatch, { status: 'SUSPENDED' }>, Schemas['UpdateWholesalerDto']>>;

/**
 * FE-46 (backend b0e9ab7, BE-66 / BE-65): sotuvchi «Sifat va choralar» — tarix, overview (jazo, ushlangan haq,
 * sahifalar sifati, qoidalar); firibgarlik sozlamalari — 21 kalit, izoh majburiy. Taklif istisnolarisiz; enum va
 * `null` qiymatlar model tipiga sig'adi.
 */
// prettier-ignore
type _SellerMeasure = Check<ExpectNoDrift<SellerMeasure, Schemas['AffiliateMeasureDto']>>;
// prettier-ignore
type _SellerMeasuresPage = Check<ExpectNoDrift<SellerMeasuresPage, Schemas['AffiliateMeasuresPageDto']>>;
// prettier-ignore
type _SellerOverview = Check<ExpectNoDrift<SellerOverview, Schemas['AffiliateMeasuresOverviewDto']>>;
// prettier-ignore
type _SellerSanction = Check<ExpectNoDrift<SellerSanction, Schemas['AffiliateSanctionDto']>>;
// prettier-ignore
type _SellerHeldFee = Check<ExpectNoDrift<SellerHeldFee, Schemas['AffiliateHeldFeeDto']>>;
// prettier-ignore
type _SellerHeldFees = Check<ExpectNoDrift<SellerHeldFees, Schemas['AffiliateHeldFeesDto']>>;
// prettier-ignore
type _SellerStreamQuality = Check<ExpectNoDrift<SellerStreamQuality, Schemas['AffiliateStreamQualityDto']>>;
// prettier-ignore
type _QualityRules = Check<ExpectNoDrift<QualityRules, Schemas['AffiliateQualityRulesDto']>>;
/** FE-58 (BE-83): sotuvchi kunlik reytingi — `GET /affiliate/quality` (`rating`, `ratingHistory`, `rules.salePercent`). */
// prettier-ignore
type _RatingRules = Check<ExpectNoDrift<RatingRules, Schemas['AffiliateQualityRulesDto']>>;
// prettier-ignore
type _RatingDay = Check<ExpectNoDrift<RatingDay, Schemas['AffiliateQualityDayDto']>>;
// prettier-ignore
type _SellerQuality = Check<ExpectNoDrift<SellerQuality, Schemas['AffiliateQualityDto']>>;
// prettier-ignore
type _RatingValues = Check<ExpectAssignable<
  [Schemas['AffiliateQualityRulesDto']['salePercent'], Schemas['AffiliateQualityDayDto']['quality'], Schemas['AffiliateQualityDayDto']['lowReasons'],
    Schemas['AffiliateQualityDayDto']['validRate'], Schemas['AffiliateQualityDayDto']['confirmRate'], Schemas['AffiliateQualityDayDto']['saleRate'],
    Schemas['AffiliateQualityDto']['quality'], Schemas['AffiliateQualityDto']['rating'], Schemas['AffiliateQualityDto']['ratingHistory'],
    Schemas['AffiliateQualityDto']['sanction'], Schemas['AffiliateQualityDto']['measures']],
  [RatingRules['salePercent'], RatingDay['quality'], RatingDay['lowReasons'],
    RatingDay['validRate'], RatingDay['confirmRate'], RatingDay['saleRate'],
    SellerQuality['quality'], SellerQuality['rating'], SellerQuality['ratingHistory'],
    SellerQuality['sanction'], SellerQuality['measures']]
>>;
// prettier-ignore
type _SellerQualityValues = Check<ExpectAssignable<
  [Schemas['AffiliateMeasureDto']['action'], Schemas['AffiliateMeasureDto']['streamId'], Schemas['AffiliateMeasureDto']['leadId'], Schemas['AffiliateSanctionDto']['kind'],
    Schemas['AffiliateHeldFeeDto']['amount'], Schemas['AffiliateStreamQualityDto']['status'], Schemas['AffiliateStreamQualityDto']['stoppedBy'],
    Schemas['AffiliateStreamQualityDto']['quality'], Schemas['AffiliateStreamQualityDto']['validRate'], Schemas['AffiliateStreamQualityDto']['warnedAt']],
  [SellerMeasure['action'], SellerMeasure['streamId'], SellerMeasure['leadId'], SellerSanction['kind'],
    SellerHeldFee['amount'], SellerStreamQuality['status'], SellerStreamQuality['stoppedBy'],
    SellerStreamQuality['quality'], SellerStreamQuality['validRate'], SellerStreamQuality['warnedAt']]
>>;
// prettier-ignore
type _FraudSettingState = Check<ExpectNoDrift<FraudSettingState, Schemas['FraudSettingStateDto']>>;
// prettier-ignore
type _FraudSettingValue = Check<ExpectNoDrift<FraudSettingValue, Schemas['FraudSettingValueDto']>>;
// prettier-ignore
type _FraudSettingSet = Check<ExpectNoDrift<FraudSettingSetResult, Schemas['FraudSettingSetResultDto']>>;
// prettier-ignore
type _FraudSettingCancel = Check<ExpectNoDrift<FraudSettingCancelResult, Schemas['FraudSettingCancelResultDto']>>;
// So'rov tanasi: izoh majburiy (`comment: string`), ortiqcha maydon yo'q.
// prettier-ignore
type _FraudSettingUpdate = Check<ExpectNoDrift<FraudSettingUpdate, Schemas['UpdateFraudSettingDto']>>;
// prettier-ignore
type _FraudSettingBodies = Check<ExpectAssignable<[FraudSettingUpdate['comment'], FraudSettingKey], [Schemas['UpdateFraudSettingDto']['comment'], Schemas['FraudSettingStateDto']['key']]>>;
// Backend kalitlari (21 ta) — hammasi ekran katalogida.
// prettier-ignore
type _FraudSettingKeys = Check<ExpectAssignable<[Schemas['FraudSettingStateDto']['key'], Schemas['FraudSettingStateDto']['group'], Schemas['FraudSettingStateDto']['unit']], [FraudSettingKey, FraudSettingState['group'], FraudSettingState['unit']]>>;

/**
 * FE-45 (BE-25 `banned-goods`, `ad-rules`; BE-64 sotuvchi qoidalari, tasdiq tanasi va qora ro'yxat) — javob va so'rov
 * tanalari backend DTO laridan oshmasin (`forbidNonWhitelisted`), tanalar DTO ga sig'sin (majburiy `reason` bilan).
 * `BlacklistQuery` — sxemada query yozilmagan, controller `BlacklistQueryDto` (`page`, `limit`, `phone`) — shu yerda qo'lda.
 */
// prettier-ignore
type _BannedItem = Check<ExpectNoDrift<BannedItem, Schemas['BannedGoodsDto']>>;
// prettier-ignore
type _BannedCreate = Check<ExpectNoDrift<BannedCreateBody, Schemas['CreateBannedGoodsDto']>>;
// prettier-ignore
type _BannedUpdate = Check<ExpectNoDrift<BannedUpdateBody, Schemas['UpdateBannedGoodsDto']>>;
// prettier-ignore
type _BannedBodies = Check<ExpectAssignable<[BannedCreateBody, BannedUpdateBody], [Schemas['CreateBannedGoodsDto'], Schemas['UpdateBannedGoodsDto']]>>;
// prettier-ignore
type _CheckItem = Check<ExpectNoDrift<CheckItem, Schemas['AdRuleDto']>>;
// prettier-ignore
type _CheckCreate = Check<ExpectNoDrift<CheckCreateBody, Schemas['CreateAdRuleDto']>>;
// prettier-ignore
type _CheckUpdate = Check<ExpectNoDrift<CheckUpdateBody, Schemas['UpdateAdRuleDto']>>;
// prettier-ignore
type _CheckBodies = Check<ExpectAssignable<[CheckCreateBody, CheckUpdateBody], [Schemas['CreateAdRuleDto'], Schemas['UpdateAdRuleDto']]>>;
// prettier-ignore
type _CheckValues = Check<ExpectAssignable<[Schemas['AdRuleDto']['places'], Schemas['AdRuleDto']['code']], [CheckItem['places'], CheckItem['code']]>>;
// prettier-ignore
type _ListDelete = Check<ExpectNoDrift<ListDeleteBody, Schemas['ModerationChangeReasonDto']>>;
// prettier-ignore
type _ListDeleted = Check<ExpectNoDrift<ListDeleted, Schemas['ModerationListDeletedDto']>>;
// prettier-ignore
type _SellerAdRules = Check<ExpectNoDrift<SellerAdRules, Schemas['AdRulesDto']>>;
// prettier-ignore
type _SellerAdRulesBanned = Check<ExpectNoDrift<SellerAdRules['banned'][number], Schemas['AdRuleBannedDto']>>;
// prettier-ignore
type _SellerAdRulesCheck = Check<ExpectNoDrift<SellerAdRules['checklist'][number], Schemas['AdRuleCheckDto']>>;
// prettier-ignore
type _ProductBannedMark = Check<ExpectNoDrift<ProductBannedMark, Schemas['ProductBannedMarkDto']>>;
// prettier-ignore
type _ApproveProductBody = Check<ExpectNoDrift<ApproveProductBody, Schemas['ApproveProductDto']>>;
// prettier-ignore
type _BlacklistEntry = Check<ExpectNoDrift<BlacklistEntry, Schemas['BlacklistEntryDto']>>;
// prettier-ignore
type _BlacklistPage = Check<ExpectNoDrift<BlacklistPage, Schemas['BlacklistPageDto']>>;
// prettier-ignore
type _BlacklistQuery = Check<ExpectNoDrift<BlacklistQuery, { page?: number; limit?: number; phone?: string }>>;
// prettier-ignore
type _BlacklistReleaseBody = Check<ExpectNoDrift<BlacklistReleaseBody, Schemas['ReleaseBlacklistDto']>>;
// prettier-ignore
type _BlacklistRelease = Check<ExpectNoDrift<BlacklistRelease, Schemas['BlacklistReleaseDto']>>;

/**
 * FE-42 (moliya hisoblari, BE-62): hisob turlari, egalar, yozuvlar va jonli MOL-1, kechki tekshiruv, Elchi hisobi va
 * posilkalari — maydon va qiymat turlari backend DTO lari bilan.
 */
// prettier-ignore
type _AccountsOverview = Check<ExpectNoDrift<AccountsOverview, Schemas['FinanceAccountsDto']>>;
// prettier-ignore
type _AccountTypeTotal = Check<ExpectNoDrift<AccountTypeTotal, Schemas['FinanceAccountTypeTotalDto']>>;
// prettier-ignore
type _AccountTypeTotalValues = Check<ExpectAssignable<Schemas['FinanceAccountTypeTotalDto'], AccountTypeTotal>>;
// prettier-ignore
type _AccountTotals = Check<ExpectNoDrift<AccountTotals, Schemas['FinanceAccountTotalsDto']>>;
// prettier-ignore
type _BalanceCheck = Check<ExpectNoDrift<BalanceCheck, Schemas['FinanceBalanceCheckDto']>>;
// prettier-ignore
type _AccountDiff = Check<ExpectNoDrift<AccountDiff, Schemas['FinanceAccountDiffDto']>>;
// prettier-ignore
type _FinanceAccount = Check<ExpectNoDrift<FinanceAccount, Schemas['FinanceAccountDto']>>;
// prettier-ignore
type _FinanceAccountValues = Check<ExpectAssignable<Schemas['FinanceAccountDto'], FinanceAccount>>;
// prettier-ignore
type _EntriesPage = Check<ExpectNoDrift<EntriesPage, Schemas['FinanceAccountEntryPageDto']>>;
// prettier-ignore
type _AccountVerification = Check<ExpectNoDrift<AccountVerification, Schemas['FinanceAccountVerificationDto']>>;
// prettier-ignore
type _LedgerEntry = Check<ExpectNoDrift<LedgerEntry, Schemas['FinanceAccountEntryDto']>>;
// prettier-ignore
type _LedgerEntryValues = Check<ExpectAssignable<Schemas['FinanceAccountEntryDto'], LedgerEntry>>;
// prettier-ignore
type _ElchiAccount = Check<ExpectNoDrift<ElchiAccount, Schemas['ElchiAccountDto']>>;
// prettier-ignore
type _ElchiAwaiting = Check<ExpectNoDrift<ElchiAwaiting, Schemas['ElchiAwaitingDto']>>;
// prettier-ignore
type _AgeBucket = Check<ExpectNoDrift<AgeBucket, Schemas['ElchiAgeBucketDto']>>;
// prettier-ignore
type _ElchiLedgerBridge = Check<ExpectNoDrift<ElchiLedgerBridge, Schemas['ElchiLedgerBridgeDto']>>;
// prettier-ignore
type _ElchiBalance = Check<ExpectNoDrift<ElchiBalance, Schemas['ElchiBalanceDto']>>;
// prettier-ignore
type _ElchiBalanceLine = Check<ExpectNoDrift<ElchiBalanceLine, Schemas['ElchiBalanceLineDto']>>;
// prettier-ignore
type _ElchiTransfers = Check<ExpectNoDrift<ElchiTransfers, Schemas['ElchiTransfersDto']>>;
// prettier-ignore
type _ElchiParcel = Check<ExpectNoDrift<ElchiParcel, Schemas['ElchiParcelDto']>>;
// prettier-ignore
type _ElchiParcelValues = Check<ExpectAssignable<Schemas['ElchiParcelDto'], ElchiParcel>>;
// prettier-ignore
type _ElchiParcelsPage = Check<ExpectNoDrift<ElchiParcelsPage, Schemas['ElchiParcelPageDto']>>;

/**
 * Operator bonuslari (FE-44): hisobot qatori va hisobot — backend `OperatorBonusReportRowDto` / `OperatorBonusReportDto`
 * (BE-51) bilan bir xil maydon va tur. Qabul mezoni 3: qatordagi sof summalar (`salesBonus`, `upsellBonus`)
 * `/operator/stats` dagi `OperatorStatsDto` bilan bir xil nom va tur — moliya ko'rgan summa operator ko'rgan summaga teng.
 */
type BonusStatsKeys = 'salesBonus' | 'upsellBonus';
// prettier-ignore
type _OperatorBonusRow = Check<ExpectNoDrift<OperatorBonusRow, Schemas['OperatorBonusReportRowDto']>>;
// prettier-ignore
type _OperatorBonusRowTypes = Check<ExpectAssignable<Schemas['OperatorBonusReportRowDto'], OperatorBonusRow>>;
// prettier-ignore
type _OperatorBonusReport = Check<ExpectNoDrift<OperatorBonusReport, Schemas['OperatorBonusReportDto']>>;
// prettier-ignore
type _OperatorBonusReportTypes = Check<ExpectAssignable<Schemas['OperatorBonusReportDto'], OperatorBonusReport>>;
// prettier-ignore
type _OperatorBonusStats = Check<ExpectNoDrift<Pick<OperatorBonusRow, BonusStatsKeys>, Schemas['OperatorStatsDto']>>;
// prettier-ignore
type _OperatorBonusStatsTypes = Check<ExpectAssignable<Pick<Schemas['OperatorStatsDto'], BonusStatsKeys>, Pick<OperatorBonusRow, BonusStatsKeys>>>;

/**
 * Yetkazish rejimi A/B sinovi (FE-79, NRX-11): sinov, guruh, farq va hisobot — backend BE-102 (`admin/delivery-tests`)
 * DTO lari bilan bir xil maydon va tur (TC1: natija API bilan bir xil). Yaratish tanasi `CreateDeliveryTestDto` dan
 * oshmaydi (`forbidNonWhitelisted`). Hisobotdagi `note` — xizmat izohi, ekranda ko'rsatilmaydi (ixtiyoriy).
 */
// prettier-ignore
type _DeliveryTest = Check<ExpectNoDrift<DeliveryTest, Schemas['DeliveryTestDto']>>;
// prettier-ignore
type _DeliveryTestTypes = Check<ExpectAssignable<Schemas['DeliveryTestDto'], DeliveryTest>>;
// prettier-ignore
type _DeliveryTestArm = Check<ExpectNoDrift<DeliveryTestArm, Schemas['DeliveryTestArmDto']>>;
// prettier-ignore
type _DeliveryTestArmTypes = Check<ExpectAssignable<Schemas['DeliveryTestArmDto'], DeliveryTestArm>>;
// prettier-ignore
type _DeliveryTestDifference = Check<ExpectNoDrift<DeliveryTestDifference, Schemas['DeliveryTestDifferenceDto']>>;
// prettier-ignore
type _DeliveryTestDifferenceTypes = Check<ExpectAssignable<Schemas['DeliveryTestDifferenceDto'], DeliveryTestDifference>>;
// prettier-ignore
type _DeliveryTestComparison = Check<ExpectNoDrift<DeliveryTestComparison, Schemas['DeliveryTestComparisonDto']>>;
// prettier-ignore
type _DeliveryTestReport = Check<ExpectNoDrift<DeliveryTestReport, Schemas['DeliveryTestReportDto']>>;
// prettier-ignore
type _DeliveryTestReportTypes = Check<ExpectAssignable<Schemas['DeliveryTestReportDto'], DeliveryTestReport>>;
// prettier-ignore
type _CreateDeliveryTestBody = Check<ExpectNoDrift<CreateDeliveryTestInput, Schemas['CreateDeliveryTestDto']>>;
// prettier-ignore
type _CreateDeliveryTestValues = Check<ExpectAssignable<CreateDeliveryTestInput, Schemas['CreateDeliveryTestDto']>>;

/**
 * Elchi quvvat prognozi (FE-79, ELC-7): prognoz, kun, viloyat, kunlik yuborish qatori va tarix sahifasi — backend BE-101
 * (`admin/elchi-forecast`, `…/dispatches`) DTO lari bilan bir xil maydon va tur (`regionName`, xato/vaqt maydonlari —
 * null bo'lishi mumkin; holat — `PENDING | SENT | FAILED | SKIPPED`).
 */
// prettier-ignore
type _ElchiForecastRegion = Check<ExpectNoDrift<ForecastRegion, Schemas['ElchiForecastRegionDto']>>;
// prettier-ignore
type _ElchiForecastRegionTypes = Check<ExpectAssignable<Schemas['ElchiForecastRegionDto'], ForecastRegion>>;
// prettier-ignore
type _ElchiForecastDay = Check<ExpectNoDrift<ForecastDay, Schemas['ElchiForecastDayDto']>>;
// prettier-ignore
type _ElchiForecastDayTypes = Check<ExpectAssignable<Schemas['ElchiForecastDayDto'], ForecastDay>>;
// prettier-ignore
type _ElchiForecast = Check<ExpectNoDrift<ElchiForecast, Schemas['ElchiForecastDto']>>;
// prettier-ignore
type _ElchiForecastTypes = Check<ExpectAssignable<Schemas['ElchiForecastDto'], ElchiForecast>>;
// prettier-ignore
type _ElchiForecastDispatch = Check<ExpectNoDrift<ForecastDispatch, Schemas['ElchiForecastDispatchDto']>>;
// prettier-ignore
type _ElchiForecastDispatchTypes = Check<ExpectAssignable<Schemas['ElchiForecastDispatchDto'], ForecastDispatch>>;
// prettier-ignore
type _ElchiForecastDispatchPage = Check<ExpectNoDrift<ForecastDispatchPage, Schemas['ElchiForecastDispatchPageDto']>>;
// prettier-ignore
type _ElchiForecastDispatchPageTypes = Check<ExpectAssignable<Schemas['ElchiForecastDispatchPageDto'], ForecastDispatchPage>>;

/**
 * FE-74: nazoratchi «Muammoli buyurtmalar» (BE-96): ro'yxat, tab sonlari, «Hal qilindi» va tarix. So'rov tanasida
 * `orderId` — yo'lda (`/supervisor/problem-orders/{orderId}/resolve`), tanada emas.
 */
// prettier-ignore
type _ProblemSignal = Check<ExpectNoDrift<ProblemSignal, Schemas['ProblemOrderSignalDto']>>;
// prettier-ignore
type _ProblemSignalValues = Check<ExpectAssignable<Schemas['ProblemOrderSignalDto'], ProblemSignal>>;
// prettier-ignore
type _ProblemCustomer = Check<ExpectNoDrift<ProblemCustomer, Schemas['ProblemOrderCustomerDto']>>;
// prettier-ignore
type _ProblemCustomerValues = Check<ExpectAssignable<Schemas['ProblemOrderCustomerDto'], ProblemCustomer>>;
// prettier-ignore
type _ProblemOrder = Check<ExpectNoDrift<ProblemOrder, Schemas['ProblemOrderDto']>>;
// prettier-ignore
type _ProblemOrderValues = Check<ExpectAssignable<Schemas['ProblemOrderDto'], ProblemOrder>>;
// prettier-ignore
type _ProblemCounts = Check<ExpectNoDrift<ProblemCounts, Schemas['ProblemOrderCountsDto']>>;
// prettier-ignore
type _ProblemOrdersPage = Check<ExpectNoDrift<ProblemOrdersPage, Schemas['ProblemOrdersPageDto']>>;
// prettier-ignore
type _ProblemOrdersPageValues = Check<ExpectAssignable<Schemas['ProblemOrdersPageDto'], ProblemOrdersPage>>;
// prettier-ignore
type _ProblemResolution = Check<ExpectNoDrift<ProblemResolution, Schemas['ProblemOrderResolutionDto']>>;
// prettier-ignore
type _ProblemResolutionValues = Check<ExpectAssignable<Schemas['ProblemOrderResolutionDto'], ProblemResolution>>;
// prettier-ignore
type _ProblemSignalRow = Check<ExpectNoDrift<ProblemSignalRow, Schemas['ProblemOrderSignalRowDto']>>;
// prettier-ignore
type _ProblemOrderHistory = Check<ExpectNoDrift<ProblemOrderHistory, Schemas['ProblemOrderHistoryDto']>>;
// prettier-ignore
type _ProblemOrderHistoryValues = Check<ExpectAssignable<Schemas['ProblemOrderHistoryDto'], ProblemOrderHistory>>;
// prettier-ignore
type _ResolveProblemBody = Check<ExpectNoDrift<Omit<ResolveProblemInput, 'orderId'>, Schemas['ResolveProblemOrderDto']>>;
// prettier-ignore
type _ResolveProblemValues = Check<ExpectAssignable<Omit<ResolveProblemInput, 'orderId'>, Schemas['ResolveProblemOrderDto']>>;
// FE-39 (BE-59): yacheyka yaratish va tahriri (`id` — yo'l parametri), SKU ko'chirish (`variantId` — yo'l parametri),
// yorliq o'lchami.
// prettier-ignore
type _CellCreateBody = Check<ExpectNoDrift<CellCreateBody, Schemas['WarehouseCellCreateDto']>>;
// prettier-ignore
type _CellCreateValues = Check<ExpectAssignable<CellCreateBody, Schemas['WarehouseCellCreateDto']>>;
// prettier-ignore
type _CellUpdateBody = Check<ExpectNoDrift<CellUpdatePayload, Schemas['WarehouseCellUpdateDto'], 'id'>>;
// prettier-ignore
type _CellUpdateValues = Check<ExpectAssignable<Omit<CellUpdatePayload, 'id'>, Schemas['WarehouseCellUpdateDto']>>;
// prettier-ignore
type _MoveSkuBody = Check<ExpectNoDrift<MoveSkuPayload, Schemas['WarehouseSkuMoveDto'], 'variantId'>>;
// prettier-ignore
type _MoveSkuValues = Check<ExpectAssignable<Omit<MoveSkuPayload, 'variantId'>, Schemas['WarehouseSkuMoveDto']>>;
// prettier-ignore
type _SkuLabelSize = Check<ExpectNoDrift<SkuLabelSize, Schemas['SkuLabelSettingsDto']>>;

/** FE-76: optovik «Tahlil» (BE-99 `GET /wholesaler/analytics`) va «Sekin sotilayotgan» (BE-98 `GET /wholesaler/stock/stale-lots`). */
// prettier-ignore
type _WholesalerAnalytics = Check<ExpectNoDrift<WholesalerAnalytics, Schemas['WholesalerAnalyticsDto']>>;
// prettier-ignore
type _WholesalerAnalyticsValues = Check<ExpectAssignable<Schemas['WholesalerAnalyticsDto'], WholesalerAnalytics>>;
// prettier-ignore
type _AnalyticsTotal = Check<ExpectNoDrift<AnalyticsTotal, Schemas['WholesalerAnalyticsTotalDto']>>;
// prettier-ignore
type _AnalyticsRegion = Check<ExpectNoDrift<AnalyticsRegion, Schemas['WholesalerAnalyticsRegionDto']>>;
// prettier-ignore
type _AnalyticsRejects = Check<ExpectNoDrift<AnalyticsRejects, Schemas['WholesalerAnalyticsRejectsDto']>>;
// prettier-ignore
type _AnalyticsRejectReason = Check<ExpectNoDrift<AnalyticsRejectReason, Schemas['WholesalerAnalyticsRejectReasonDto']>>;
// prettier-ignore
type _AnalyticsWeek = Check<ExpectNoDrift<AnalyticsWeek, Schemas['WholesalerAnalyticsWeekDto']>>;
// prettier-ignore
type _StaleLots = Check<ExpectNoDrift<StaleLots, Schemas['WholesalerStaleLotsDto']>>;
// prettier-ignore
type _StaleLotsValues = Check<ExpectAssignable<Schemas['WholesalerStaleLotsDto'], StaleLots>>;
// prettier-ignore
type _StaleLot = Check<ExpectNoDrift<StaleLot, Schemas['WholesalerStaleLotDto']>>;
// prettier-ignore
type _StaleLotReturnRequest = Check<ExpectNoDrift<StaleLotReturnRequest, Schemas['WholesalerStockLotReturnRequestDto']>>;

/** FE-63: smena jadvali va davomat (BE-88 `/supervisor/shifts*`, `/operator/shifts*`). */
// prettier-ignore
type _Shift = Check<ExpectNoDrift<Shift, Schemas['OperatorShiftDto']>>;
// prettier-ignore
type _ShiftValues = Check<ExpectAssignable<Schemas['OperatorShiftDto'], Shift>>;
// prettier-ignore
type _ShiftDay = Check<ExpectNoDrift<ShiftDay, Schemas['OperatorShiftDayDto']>>;
// prettier-ignore
type _ShiftDayValues = Check<ExpectAssignable<Schemas['OperatorShiftDayDto'], ShiftDay>>;
// prettier-ignore
type _ShiftSummary = Check<ExpectNoDrift<ShiftSummary, Schemas['OperatorShiftSummaryDto']>>;
// prettier-ignore
type _ShiftSummaryValues = Check<ExpectAssignable<Schemas['OperatorShiftSummaryDto'], ShiftSummary>>;
// prettier-ignore
type _ShiftReport = Check<ExpectNoDrift<ShiftReport, Schemas['OperatorShiftReportDto']>>;
// prettier-ignore
type _ShiftReportValues = Check<ExpectAssignable<Schemas['OperatorShiftReportDto'], ShiftReport>>;
// prettier-ignore
type _CreateShiftBody = Check<ExpectNoDrift<CreateShiftBody, Schemas['CreateOperatorShiftDto']>>;
// prettier-ignore
type _CreateShiftValues = Check<ExpectAssignable<CreateShiftBody, Schemas['CreateOperatorShiftDto']>>;
// prettier-ignore
type _UpdateShiftBody = Check<ExpectNoDrift<UpdateShiftBody, Schemas['UpdateOperatorShiftDto']>>;
// prettier-ignore
type _UpdateShiftValues = Check<ExpectAssignable<UpdateShiftBody, Schemas['UpdateOperatorShiftDto']>>;

/** FE-59: Telegram bot (BE-84 `/notifications/telegram*`) — holat, turlar, havola, tur belgisi. */
// prettier-ignore
type _TelegramConnection = Check<ExpectNoDrift<TelegramConnection, Schemas['TelegramConnectionDto']>>;
// prettier-ignore
type _TelegramConnectionValues = Check<ExpectAssignable<
  [Schemas['TelegramConnectionDto']['available'], Schemas['TelegramConnectionDto']['status'], Schemas['TelegramConnectionDto']['username'],
    Schemas['TelegramConnectionDto']['linkedAt'], Schemas['TelegramConnectionDto']['disconnectedAt'], Schemas['TelegramConnectionDto']['disconnectReason']],
  [TelegramConnection['available'], TelegramConnection['status'], TelegramConnection['username'],
    TelegramConnection['linkedAt'], TelegramConnection['disconnectedAt'], TelegramConnection['disconnectReason']]
>>;
// prettier-ignore
type _TelegramTopic = Check<ExpectNoDrift<TelegramTopic, Schemas['TelegramTopicDto']>>;
// prettier-ignore
type _TelegramTopicValues = Check<ExpectAssignable<Schemas['TelegramTopicDto'], TelegramTopic>>;
/** Backend turlari tarjima ro'yxatida bor (yangi tur qo'shilsa — tarjimasi bilan qo'shiladi). */
// prettier-ignore
type _TelegramTopicKey = Check<ExpectAssignable<Schemas['TelegramTopicDto']['key'], TelegramTopicKey>>;
// prettier-ignore
type _TelegramLink = Check<ExpectNoDrift<TelegramLink, Schemas['TelegramLinkDto']>>;
// prettier-ignore
type _TelegramLinkValues = Check<ExpectAssignable<Schemas['TelegramLinkDto'], TelegramLink>>;
// prettier-ignore
type _UpdateTelegramTopicBody = Check<ExpectNoDrift<UpdateTelegramTopicBody, Schemas['UpdateTelegramTopicDto']>>;
// prettier-ignore
type _UpdateTelegramTopicValues = Check<ExpectAssignable<UpdateTelegramTopicBody, Schemas['UpdateTelegramTopicDto']>>;

/**
 * Sotuvchi akademiyasi (FE-60, SOT-11): kurslar, progress, dars, savol (to'g'ri javobsiz), test natijasi va belgi —
 * backend BE-85 (`affiliate/academy/*`) DTO lari bilan bir xil maydon va tur. Test tanasi — `SubmitAcademyTestDto`.
 */
// prettier-ignore
type _AcademyBadge = Check<ExpectNoDrift<AcademyBadge, Schemas['AcademyBadgeDto']>>;
// prettier-ignore
type _AcademyBadgeTypes = Check<ExpectAssignable<Schemas['AcademyBadgeDto'], AcademyBadge>>;
// prettier-ignore
type _AcademyProgress = Check<ExpectNoDrift<AcademyProgress, Schemas['AcademyProgressDto']>>;
// prettier-ignore
type _AcademyProgressTypes = Check<ExpectAssignable<Schemas['AcademyProgressDto'], AcademyProgress>>;
// prettier-ignore
type _AcademyCourseSummary = Check<ExpectNoDrift<AcademyCourseSummary, Schemas['AcademyCourseSummaryDto']>>;
// prettier-ignore
type _AcademyCourseSummaryTypes = Check<ExpectAssignable<Schemas['AcademyCourseSummaryDto'], AcademyCourseSummary>>;
// prettier-ignore
type _AcademyLesson = Check<ExpectNoDrift<AcademyLesson, Schemas['AcademyLessonDto']>>;
// prettier-ignore
type _AcademyLessonTypes = Check<ExpectAssignable<Schemas['AcademyLessonDto'], AcademyLesson>>;
// prettier-ignore
type _AcademyQuestion = Check<ExpectNoDrift<AcademyQuestion, Schemas['AcademyQuestionDto']>>;
// prettier-ignore
type _AcademyQuestionTypes = Check<ExpectAssignable<Schemas['AcademyQuestionDto'], AcademyQuestion>>;
// prettier-ignore
type _AcademyCourse = Check<ExpectNoDrift<AcademyCourse, Schemas['AcademyCourseDto']>>;
// prettier-ignore
type _AcademyCourseTypes = Check<ExpectAssignable<Schemas['AcademyCourseDto'], AcademyCourse>>;
// prettier-ignore
type _AcademyAttemptResult = Check<ExpectNoDrift<AcademyAttemptResult, Schemas['AcademyAttemptResultDto']>>;
// prettier-ignore
type _AcademyAttemptResultTypes = Check<ExpectAssignable<Schemas['AcademyAttemptResultDto'], AcademyAttemptResult>>;
// prettier-ignore
type _AcademyLessonViewed = Check<ExpectNoDrift<AcademyLessonViewed, Schemas['AcademyLessonViewedDto']>>;
// prettier-ignore
type _AcademyLessonViewedTypes = Check<ExpectAssignable<Schemas['AcademyLessonViewedDto'], AcademyLessonViewed>>;
// prettier-ignore
type _AcademyAnswer = Check<ExpectNoDrift<AcademyAnswer, Schemas['AcademyAnswerDto']>>;
// prettier-ignore
type _AcademyAnswerValues = Check<ExpectAssignable<AcademyAnswer, Schemas['AcademyAnswerDto']>>;
// prettier-ignore
type _SubmitAcademyTestBody = Check<ExpectNoDrift<SubmitAcademyTestBody, Schemas['SubmitAcademyTestDto']>>;
// prettier-ignore
type _SubmitAcademyTestValues = Check<ExpectAssignable<SubmitAcademyTestBody, Schemas['SubmitAcademyTestDto']>>;

/**
 * Admin akademiyasi (FE-61, SOT-11): kurslar, dars (video), test savollari (to'g'ri javob bilan), e’lon — backend BE-85
 * (`admin/academy/*`) javob DTO lari va so'rov tanalari bilan bir xil maydon va tur. Video yuklash — BE-08 policy.
 */
// prettier-ignore
type _AdminAcademySummary = Check<ExpectNoDrift<AdminAcademyCourseSummary, Schemas['AcademyCourseAdminSummaryDto']>>;
// prettier-ignore
type _AdminAcademySummaryTypes = Check<ExpectAssignable<Schemas['AcademyCourseAdminSummaryDto'], AdminAcademyCourseSummary>>;
// prettier-ignore
type _AdminAcademyCourse = Check<ExpectNoDrift<AdminAcademyCourse, Schemas['AcademyCourseAdminDto']>>;
// prettier-ignore
type _AdminAcademyCourseTypes = Check<ExpectAssignable<Schemas['AcademyCourseAdminDto'], AdminAcademyCourse>>;
// prettier-ignore
type _AdminAcademyLesson = Check<ExpectNoDrift<AdminAcademyLesson, Schemas['AcademyLessonAdminDto']>>;
// prettier-ignore
type _AdminAcademyLessonTypes = Check<ExpectAssignable<Schemas['AcademyLessonAdminDto'], AdminAcademyLesson>>;
// prettier-ignore
type _AdminAcademyQuestion = Check<ExpectNoDrift<AdminAcademyQuestion, Schemas['AcademyQuestionAdminDto']>>;
// prettier-ignore
type _AdminAcademyQuestionTypes = Check<ExpectAssignable<Schemas['AcademyQuestionAdminDto'], AdminAcademyQuestion>>;
// prettier-ignore
type _AcademyVideoPolicy = Check<ExpectNoDrift<AcademyVideoUploadPolicy, Schemas['CreativeUploadPolicyDto']>>;
// prettier-ignore
type _AcademyVideoPolicyTypes = Check<ExpectAssignable<Schemas['CreativeUploadPolicyDto'], AcademyVideoUploadPolicy>>;
// prettier-ignore
type _AcademyDeleted = Check<ExpectNoDrift<AcademyDeleted, Schemas['AcademyDeletedDto']>>;
// prettier-ignore
type _CreateAcademyCourse = Check<ExpectNoDrift<CreateAcademyCourseBody, Schemas['CreateAcademyCourseDto']>>;
// prettier-ignore
type _CreateAcademyCourseValues = Check<ExpectAssignable<CreateAcademyCourseBody, Schemas['CreateAcademyCourseDto']>>;
// prettier-ignore
type _UpdateAcademyCourse = Check<ExpectNoDrift<UpdateAcademyCourseBody, Schemas['UpdateAcademyCourseDto']>>;
// prettier-ignore
type _UpdateAcademyCourseValues = Check<ExpectAssignable<UpdateAcademyCourseBody, Schemas['UpdateAcademyCourseDto']>>;
// prettier-ignore
type _SetAcademyStatus = Check<ExpectNoDrift<SetAcademyCourseStatusBody, Schemas['SetAcademyCourseStatusDto']>>;
// prettier-ignore
type _SetAcademyStatusValues = Check<ExpectAssignable<SetAcademyCourseStatusBody, Schemas['SetAcademyCourseStatusDto']>>;
// prettier-ignore
type _AcademyVideoUpload = Check<ExpectNoDrift<AcademyVideoUploadBody, Schemas['AcademyVideoUploadRequestDto']>>;
// prettier-ignore
type _AcademyVideoUploadValues = Check<ExpectAssignable<AcademyVideoUploadBody, Schemas['AcademyVideoUploadRequestDto']>>;
// prettier-ignore
type _CreateAcademyLesson = Check<ExpectNoDrift<CreateAcademyLessonBody, Schemas['CreateAcademyLessonDto']>>;
// prettier-ignore
type _CreateAcademyLessonValues = Check<ExpectAssignable<CreateAcademyLessonBody, Schemas['CreateAcademyLessonDto']>>;
// prettier-ignore
type _UpdateAcademyLesson = Check<ExpectNoDrift<UpdateAcademyLessonBody, Schemas['UpdateAcademyLessonDto']>>;
// prettier-ignore
type _UpdateAcademyLessonValues = Check<ExpectAssignable<UpdateAcademyLessonBody, Schemas['UpdateAcademyLessonDto']>>;
// prettier-ignore
type _CreateAcademyQuestion = Check<ExpectNoDrift<CreateAcademyQuestionBody, Schemas['CreateAcademyQuestionDto']>>;
// prettier-ignore
type _CreateAcademyQuestionValues = Check<ExpectAssignable<CreateAcademyQuestionBody, Schemas['CreateAcademyQuestionDto']>>;
// prettier-ignore
type _UpdateAcademyQuestion = Check<ExpectNoDrift<UpdateAcademyQuestionBody, Schemas['UpdateAcademyQuestionDto']>>;
// prettier-ignore
type _UpdateAcademyQuestionValues = Check<ExpectAssignable<UpdateAcademyQuestionBody, Schemas['UpdateAcademyQuestionDto']>>;

// Sayt kontenti (FE-55): bannerlar — C6.9 `banner.dto.ts`, to‘plamlar — BE-136 `collection.dto.ts`.
// prettier-ignore
type _SiteBanner = Check<ExpectNoDrift<SiteBanner, Schemas['BannerDto']>>;
// prettier-ignore
type _SiteBannerValues = Check<ExpectAssignable<Schemas['BannerDto'], SiteBanner>>;
// prettier-ignore
type _CreateBanner = Check<ExpectNoDrift<CreateBannerBody, Schemas['CreateBannerDto']>>;
// prettier-ignore
type _CreateBannerValues = Check<ExpectAssignable<CreateBannerBody, Schemas['CreateBannerDto']>>;
// prettier-ignore
type _UpdateBanner = Check<ExpectNoDrift<UpdateBannerBody, Schemas['UpdateBannerDto']>>;
// prettier-ignore
type _UpdateBannerValues = Check<ExpectAssignable<UpdateBannerBody, Schemas['UpdateBannerDto']>>;
// prettier-ignore
type _ReorderBanners = Check<ExpectNoDrift<ReorderBody, Schemas['ReorderBannersDto']>>;
// prettier-ignore
type _ReorderBannersValues = Check<ExpectAssignable<ReorderBody, Schemas['ReorderBannersDto']>>;
// prettier-ignore
type _ReorderItem = Check<ExpectNoDrift<ReorderBody['items'][number], Schemas['ReorderBannerItemDto']>>;
// prettier-ignore
type _ReorderCollectionsValues = Check<ExpectAssignable<ReorderBody, Schemas['ReorderCollectionsDto']>>;
// prettier-ignore
type _BannerImage = Check<ExpectNoDrift<UploadedImage, Schemas['UploadedFileDto']>>;
// prettier-ignore
type _BannerImageValues = Check<ExpectAssignable<Schemas['UploadedFileDto'], UploadedImage>>;
// prettier-ignore
type _DeletedBanner = Check<ExpectNoDrift<DeletedContent, Schemas['DeleteBannerResultDto']>>;
// prettier-ignore
type _DeletedCollection = Check<ExpectAssignable<Schemas['DeleteCollectionResultDto'], DeletedContent>>;
// prettier-ignore
type _CollectionProduct = Check<ExpectNoDrift<CollectionProduct, Schemas['CollectionProductDto']>>;
// prettier-ignore
type _CollectionProductValues = Check<ExpectAssignable<Schemas['CollectionProductDto'], CollectionProduct>>;
// prettier-ignore
type _SiteCollection = Check<ExpectNoDrift<SiteCollection, Schemas['CollectionDto']>>;
// prettier-ignore
type _SiteCollectionValues = Check<ExpectAssignable<Schemas['CollectionDto'], SiteCollection>>;
// prettier-ignore
type _CreateCollection = Check<ExpectNoDrift<CreateCollectionBody, Schemas['CreateCollectionDto']>>;
// prettier-ignore
type _CreateCollectionValues = Check<ExpectAssignable<CreateCollectionBody, Schemas['CreateCollectionDto']>>;
// prettier-ignore
type _UpdateCollection = Check<ExpectNoDrift<UpdateCollectionBody, Schemas['UpdateCollectionDto']>>;
// prettier-ignore
type _UpdateCollectionValues = Check<ExpectAssignable<UpdateCollectionBody, Schemas['UpdateCollectionDto']>>;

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
  _PolicyUpdateComment,
  _ElchiTariffInput,
  _ElchiTariffComment,
  _LeadSettingState,
  _LeadSettingValue,
  _LeadSettingUpdate,
  _LeadSettingCancel,
  _FinanceSettingUpdate,
  _SettingValue,
  _SettingState,
  _FinanceWithdrawal,
  _WithdrawalApproval,
  _SelfEmployedApplication,
  _SelfEmployedDetail,
  _LeadItem,
  _LeadUpsellOffer,
  _LeadCard,
  _LeadCardPhone,
  _LeadResultAccepted,
  _LeadPrevious,
  _OperatorState,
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
  _WholesalerReturnLine,
  _WholesalerReturnLineSource,
  _WarehouseOtAct,
  _WarehouseOtActStatus,
  _WholesalerSignedScan,
  _WholesalerReturnGroup,
  _WholesalerReturnUpcoming,
  _WholesalerReturnBoard,
  _WholesalerHandover,
  _RemittanceItemPage,
  _AwaitingDay,
  _LateSummary,
  _NullableRecon,
  _WholesalerProfile,
  _CabinetDocument,
  _StockLot,
  _StockMovement,
  _StockMovementSource,
  _StockMovementAct,
  _StockMovementPage,
  _StockHandover,
  _StockHandoverLast,
  _StockDefect,
  _StockDefectAct,
  _StockDefects,
  _StockReturnAct,
  _StockInProgress,
  _StockReturning,
  _StockReceiving,
  _StockReserved,
  _LotReturnRequest,
  _LotReturnRequestResult,
  _ProductSales,
  _ProductSalesCredited,
  _ProductReturns,
  _ProductReturn,
  _WholesalerOrderRow,
  _WholesalerOrderRowValues,
  _WholesalerOrderPage,
  _WholesalerOrderCounts,
  _WholesalerReturnRow,
  _WholesalerReturnRowValues,
  _WholesalerReturnSorting,
  _WholesalerReturnAct,
  _WholesalerReturnActValues,
  _WholesalerReturnsPage,
  _WholesalerReturnCounts,
  _ShipmentDispute,
  _ShipmentDisputeAnswer,
  _RequisitesChangeInput,
  _RequisitesChangeView,
  _BankChangeInput,
  _BankChangeView,
  _CodeChallenge,
  _PhoneChangeInput,
  _PhoneChangeConfirm,
  _PhoneChangeResult,
  _Wholesaler,
  _WholesalerCabinet,
  _BankChangeRequest,
  _ReviewDecisions,
  _OperatorPhone,
  _OperatorPhoneInput,
  _CreateProductBody,
  _UpdateProductBody,
  _CreateWholesalerBody,
  _SuspendWholesalerBody,
  _GeoSync,
  _ElchiRefresh,
  _ElchiRefreshValues,
  _ElchiResend,
  _SellerMeasure,
  _SellerMeasuresPage,
  _SellerOverview,
  _SellerSanction,
  _SellerHeldFee,
  _SellerHeldFees,
  _SellerStreamQuality,
  _QualityRules,
  _RatingRules,
  _RatingDay,
  _SellerQuality,
  _RatingValues,
  _SellerQualityValues,
  _FraudSettingState,
  _FraudSettingValue,
  _FraudSettingSet,
  _FraudSettingCancel,
  _FraudSettingUpdate,
  _FraudSettingBodies,
  _FraudSettingKeys,
  _BannedItem,
  _BannedCreate,
  _BannedUpdate,
  _BannedBodies,
  _CheckItem,
  _CheckCreate,
  _CheckUpdate,
  _CheckBodies,
  _CheckValues,
  _ListDelete,
  _ListDeleted,
  _SellerAdRules,
  _SellerAdRulesBanned,
  _SellerAdRulesCheck,
  _ProductBannedMark,
  _ApproveProductBody,
  _BlacklistEntry,
  _BlacklistPage,
  _BlacklistQuery,
  _BlacklistReleaseBody,
  _BlacklistRelease,
  _AccountsOverview,
  _AccountTypeTotal,
  _AccountTypeTotalValues,
  _AccountTotals,
  _BalanceCheck,
  _AccountDiff,
  _FinanceAccount,
  _FinanceAccountValues,
  _EntriesPage,
  _AccountVerification,
  _LedgerEntry,
  _LedgerEntryValues,
  _ElchiAccount,
  _ElchiAwaiting,
  _AgeBucket,
  _ElchiLedgerBridge,
  _ElchiBalance,
  _ElchiBalanceLine,
  _ElchiTransfers,
  _ElchiParcel,
  _ElchiParcelValues,
  _ElchiParcelsPage,
  _SellersQuery,
  _SellersQueryValues,
  _StreamsQuery,
  _StreamsQueryValues,
  _StreamStopBody,
  _StreamResumeBody,
  _StreamResumeValues,
  _BlockUserBody,
  _OperatorBonusRow,
  _OperatorBonusRowTypes,
  _OperatorBonusReport,
  _OperatorBonusReportTypes,
  _OperatorBonusStats,
  _OperatorBonusStatsTypes,
  _LegalDocument,
  _LegalDocumentValues,
  _PublishLegalBody,
  _PublishLegalValues,
  _DeliveryTest,
  _DeliveryTestTypes,
  _DeliveryTestArm,
  _DeliveryTestArmTypes,
  _DeliveryTestDifference,
  _DeliveryTestDifferenceTypes,
  _DeliveryTestComparison,
  _DeliveryTestReport,
  _DeliveryTestReportTypes,
  _CreateDeliveryTestBody,
  _CreateDeliveryTestValues,
  _ElchiForecastRegion,
  _ElchiForecastRegionTypes,
  _ElchiForecastDay,
  _ElchiForecastDayTypes,
  _ElchiForecast,
  _ElchiForecastTypes,
  _ElchiForecastDispatch,
  _ElchiForecastDispatchTypes,
  _ElchiForecastDispatchPage,
  _ElchiForecastDispatchPageTypes,
  _ProblemSignal,
  _ProblemSignalValues,
  _ProblemCustomer,
  _ProblemCustomerValues,
  _ProblemOrder,
  _ProblemOrderValues,
  _ProblemCounts,
  _ProblemOrdersPage,
  _ProblemOrdersPageValues,
  _ProblemResolution,
  _ProblemResolutionValues,
  _ProblemSignalRow,
  _ProblemOrderHistory,
  _ProblemOrderHistoryValues,
  _ResolveProblemBody,
  _ResolveProblemValues,
  _CellCreateBody,
  _CellCreateValues,
  _CellUpdateBody,
  _CellUpdateValues,
  _MoveSkuBody,
  _MoveSkuValues,
  _SkuLabelSize,
  _WholesalerAnalytics,
  _WholesalerAnalyticsValues,
  _AnalyticsTotal,
  _AnalyticsRegion,
  _AnalyticsRejects,
  _AnalyticsRejectReason,
  _AnalyticsWeek,
  _StaleLots,
  _StaleLotsValues,
  _StaleLot,
  _StaleLotReturnRequest,
  _AcademyBadge,
  _AcademyBadgeTypes,
  _AcademyProgress,
  _AcademyProgressTypes,
  _AcademyCourseSummary,
  _AcademyCourseSummaryTypes,
  _AcademyLesson,
  _AcademyLessonTypes,
  _AcademyQuestion,
  _AcademyQuestionTypes,
  _AcademyCourse,
  _AcademyCourseTypes,
  _AcademyAttemptResult,
  _AcademyAttemptResultTypes,
  _AcademyLessonViewed,
  _AcademyLessonViewedTypes,
  _AcademyAnswer,
  _AcademyAnswerValues,
  _SubmitAcademyTestBody,
  _SubmitAcademyTestValues,
  _AdminAcademySummary,
  _AdminAcademySummaryTypes,
  _AdminAcademyCourse,
  _AdminAcademyCourseTypes,
  _AdminAcademyLesson,
  _AdminAcademyLessonTypes,
  _AdminAcademyQuestion,
  _AdminAcademyQuestionTypes,
  _AcademyVideoPolicy,
  _AcademyVideoPolicyTypes,
  _AcademyDeleted,
  _CreateAcademyCourse,
  _CreateAcademyCourseValues,
  _UpdateAcademyCourse,
  _UpdateAcademyCourseValues,
  _SetAcademyStatus,
  _SetAcademyStatusValues,
  _AcademyVideoUpload,
  _AcademyVideoUploadValues,
  _CreateAcademyLesson,
  _CreateAcademyLessonValues,
  _UpdateAcademyLesson,
  _UpdateAcademyLessonValues,
  _CreateAcademyQuestion,
  _CreateAcademyQuestionValues,
  _UpdateAcademyQuestion,
  _UpdateAcademyQuestionValues,
  _SiteBanner,
  _SiteBannerValues,
  _CreateBanner,
  _CreateBannerValues,
  _UpdateBanner,
  _UpdateBannerValues,
  _ReorderBanners,
  _ReorderBannersValues,
  _ReorderItem,
  _ReorderCollectionsValues,
  _BannerImage,
  _BannerImageValues,
  _DeletedBanner,
  _DeletedCollection,
  _CollectionProduct,
  _CollectionProductValues,
  _SiteCollection,
  _SiteCollectionValues,
  _CreateCollection,
  _CreateCollectionValues,
  _UpdateCollection,
  _UpdateCollectionValues,
  _Shift,
  _ShiftValues,
  _ShiftDay,
  _ShiftDayValues,
  _ShiftSummary,
  _ShiftSummaryValues,
  _ShiftReport,
  _ShiftReportValues,
  _CreateShiftBody,
  _CreateShiftValues,
  _UpdateShiftBody,
  _UpdateShiftValues,
  _TelegramConnection,
  _TelegramConnectionValues,
  _TelegramTopic,
  _TelegramTopicValues,
  _TelegramTopicKey,
  _TelegramLink,
  _TelegramLinkValues,
  _UpdateTelegramTopicBody,
  _UpdateTelegramTopicValues,
];
