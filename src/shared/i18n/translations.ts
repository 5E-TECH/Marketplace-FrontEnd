import type { Language } from '../../features/preferences/model/preferencesSlice';
import { adminTranslations } from './adminTranslations';
import { adminPriceTranslations } from './adminPriceTranslations';
import { operatorOrderTranslations } from './operatorOrderTranslations';
import { operatorMultiTranslations } from './operatorMultiTranslations';
import { adminUpsellTranslations } from './adminUpsellTranslations';
import { softphoneTranslations } from './softphoneTranslations';
import { adminLeadsTranslations } from './adminLeadsTranslations';
import { ordersTranslations } from './ordersTranslations';
import { orderCardTranslations } from './orderCardTranslations';
import { wholesalerCardTranslations } from './wholesalerCardTranslations';
import { wholesalersTranslations } from './wholesalersTranslations';
import { productFormTranslations } from './productFormTranslations';
import { twoFactorTranslations } from './twoFactorTranslations';
import { staffTranslations } from './staffTranslations';
import { accessTranslations } from './accessTranslations';
import { adminProductsTranslations } from './adminProductsTranslations';
import { accountTranslations } from './accountTranslations';
import { commerceTranslations } from './commerceTranslations';
import { storefrontTranslations } from './storefrontTranslations';
import { adminOpsTranslations } from './adminOpsTranslations';
import { notificationTranslations } from './notificationTranslations';
import { shellTranslations } from './shellTranslations';
import { foundationTranslations } from './foundationTranslations';
import { sellerAuthTranslations } from './sellerAuthTranslations';
import { sellerHomeTranslations } from './sellerHomeTranslations';
import { sellerProfileTranslations } from './sellerProfileTranslations';
import { sellerStatsTranslations } from './sellerStatsTranslations';
import { sellerOffersTranslations } from './sellerOffersTranslations';
import { sellerOfferDetailTranslations } from './sellerOfferDetailTranslations';
import { operatorWorkspaceTranslations } from './operatorWorkspaceTranslations';
import { statusTranslations } from './statusTranslations';
import { sharedUiTranslations } from './sharedUiTranslations';
import { fulfillmentTranslations } from './fulfillmentTranslations';
import { inboundTranslations } from './inboundTranslations';
import { skuCellsTranslations } from './skuCellsTranslations';
import { warehouseTodayTranslations } from './warehouseTodayTranslations';
import { returnsTranslations } from './returnsTranslations';
import { wholesalerGateTranslations } from './wholesalerGateTranslations';
import { wholesalerPanelTranslations } from './wholesalerPanelTranslations';
import { wholesalerProductsTranslations } from './wholesalerProductsTranslations';
import { wholesalerOfferTranslations } from './wholesalerOfferTranslations';
import { wholesalerProductCardTranslations } from './wholesalerProductCardTranslations';
import { wholesalerProfileTranslations } from './wholesalerProfileTranslations';
import { wholesalerShipmentCardTranslations } from './wholesalerShipmentCardTranslations';
import { wholesalerShipmentTranslations } from './wholesalerShipmentTranslations';
import { wholesalerStockTranslations } from './wholesalerStockTranslations';
import { financeReconciliationTranslations } from './financeReconciliationTranslations';
import { adminIntegrationTranslations } from './adminIntegrationTranslations';
import { financeWithdrawalsTranslations } from './financeWithdrawalsTranslations';
import { financeAccountsTranslations } from './financeAccountsTranslations';
import { financeSettlementsTranslations } from './financeSettlementsTranslations';
import { financeBonusReceiptsTranslations } from './financeBonusReceiptsTranslations';
import { selfEmployedReviewTranslations } from './selfEmployedReviewTranslations';
import { financeTaxTranslations } from './financeTaxTranslations';
import { financePanelTranslations } from './financePanelTranslations';
import { supervisorTranslations } from './supervisorTranslations';
import { redListTranslations } from './redListTranslations';
import { problemOrdersTranslations } from './problemOrdersTranslations';
import { sellerRatingTranslations } from './sellerRatingTranslations';
import { telegramTranslations } from './telegramTranslations';
import { supervisorWorkspaceTranslations } from './supervisorWorkspaceTranslations';
import { operatorProfileTranslations } from './operatorProfileTranslations';
import { callsPagesTranslations } from './callsPagesTranslations';
import { fraudTranslations } from './fraudTranslations';
import { feeHoldTranslations } from './feeHoldTranslations';
import { adminSellersTranslations } from './adminSellersTranslations';
import { moderationListsTranslations } from './moderationListsTranslations';
import { blacklistTranslations } from './blacklistTranslations';
import { sellerRulesTranslations } from './sellerRulesTranslations';
import { operatorPhoneTranslations } from './operatorPhoneTranslations';
import { remoteWorkTranslations } from './remoteWorkTranslations';
import { passwordLoginTranslations } from './passwordLoginTranslations';
import { deviceBindingTranslations } from './deviceBindingTranslations';
import { fraudSettingsTranslations } from './fraudSettingsTranslations';
import { sellerQualityTranslations } from './sellerQualityTranslations';
import { integrationTranslations } from './integrationTranslations';
import { platformSettingsTranslations } from './platformSettingsTranslations';
import { priceLevelsTranslations } from './priceLevelsTranslations';
import { legalDocsTranslations } from './legalDocsTranslations';
import { sellerFinanceTranslations } from './sellerFinanceTranslations';
import { dashboardTranslations } from './dashboardTranslations';
import { wholesalerPaymentsTranslations } from './wholesalerPaymentsTranslations';
import { sellerLeadsTranslations } from './sellerLeadsTranslations';
import { wholesalerOrdersTranslations } from './wholesalerOrdersTranslations';
import { wholesalerAnalyticsTranslations } from './wholesalerAnalyticsTranslations';
import { complaintTranslations } from './complaintTranslations';
import { apiErrorTranslations } from './apiErrorTranslations';
import { supervisorReportTranslations } from './supervisorReportTranslations';
import { deliveryTestTranslations } from './deliveryTestTranslations';
import { elchiForecastTranslations } from './elchiForecastTranslations';
import { operatorMarketTranslations } from './operatorMarketTranslations';
import { shiftTranslations } from './shiftTranslations';
import { leadDistributionTranslations } from './leadDistributionTranslations';
import { broadcastTranslations } from './broadcastTranslations';
import { callEvaluationTranslations } from './callEvaluationTranslations';
import { inventoryCountTranslations } from './inventoryCountTranslations';
import { sellerAcademyTranslations } from './sellerAcademyTranslations';
import { adminAcademyTranslations } from './adminAcademyTranslations';
import { siteContentTranslations } from './siteContentTranslations';
import { telephonyTranslations } from './telephonyTranslations';
import { liveCallsTranslations } from './liveCallsTranslations';

export const translations = {
  uz: {
    'common.search': 'Qidirish...', 'common.save': 'Saqlash', 'common.cancel': 'Bekor',
    'common.add': 'Qo‘shish', 'common.retry': 'Qayta urinish', 'common.confirm': 'Tasdiqlash', 'common.back': 'Orqaga',
'common.unknown': 'Noma’lum',    'common.yes': 'Ha', 'common.no': 'Yo‘q', 'common.edit': 'Tahrirlash',
    'common.delete': 'O‘chirish', 'common.actions': 'Amallar', 'common.status': 'Holati',
    'common.createdAt': 'Yaratilgan', 'common.updatedAt': 'Yangilangan', 'common.details': 'Tafsilotlar', 'common.clear': 'Tozalash',
    'pagination.total': 'Jami {total} ta', 'pagination.range': '{from}–{to} / {total} ta',
    'status.active': 'Faol', 'status.inactive': 'Nofaol', 'status.blocked': 'Bloklangan', 'status.hidden': 'Yashirilgan',
'status.new': 'Yangi', 'status.confirmed': 'Tasdiqlangan',
'status.shipped': 'Yo‘lda', 'status.delivered': 'Yetkazildi',
'status.low': 'Kam qoldiq', 'status.draft': 'Qoralama',
'status.paid': 'To‘langan', 'status.approved': 'Tasdiqlangan',
'status.partiallyFulfilled': 'Qisman bajarilgan',
'status.refunded': 'Qaytarilgan', 'status.archived': 'Arxivlangan',
'status.shipmentCreated': 'Pochtaga topshirildi',
'status.onTheRoad': 'Yo‘lda', 'status.returned': 'Qaytarildi',
    'state.empty.title': 'Hozircha ma’lumot yo‘q', 'state.empty.description': 'Birinchi yozuvni qo‘shib ishni boshlang.',
    'state.error.title': 'Ma’lumotni yuklab bo‘lmadi', 'state.error.description': 'Internet aloqasini tekshirib, qayta urinib ko‘ring.',
    'state.forbidden.title': 'Bu bo‘lim hozircha yopiq', 'state.forbidden.description': 'Do‘kon tasdiqlangandan keyin bu bo‘lim ochiladi.',
'header.notifications': 'Bildirishnomalar',
'adminNav.sellerList': 'Sotuvchilar',
    'adminNav.categories': 'Kategoriyalar','adminNav.users': 'Foydalanuvchilar',
    'nav.home': 'Bosh sahifa','nav.profile': 'Mening profilim',
    'nav.products': 'Mahsulotlar','nav.stock': 'Qoldiq',
    'nav.orders': 'Buyurtmalar','nav.settings': 'Sozlamalar','users.password':'Parol',...adminTranslations.uz,
    ...accountTranslations.uz,
    ...commerceTranslations.uz,
    ...storefrontTranslations.uz,
    ...adminOpsTranslations.uz,
    ...notificationTranslations.uz,
    ...shellTranslations.uz,
    ...foundationTranslations.uz,
    ...sellerAuthTranslations.uz,
    ...sellerHomeTranslations.uz,
    ...sellerProfileTranslations.uz,
    ...sellerStatsTranslations.uz,
    ...sellerOffersTranslations.uz,
    ...sellerOfferDetailTranslations.uz,
    ...adminProductsTranslations.uz,
    ...adminPriceTranslations.uz,
    ...operatorOrderTranslations.uz,
    ...operatorMultiTranslations.uz,
    ...adminUpsellTranslations.uz,
    ...softphoneTranslations.uz,
    ...adminLeadsTranslations.uz,
    ...ordersTranslations.uz,
    ...orderCardTranslations.uz,
    ...wholesalersTranslations.uz,
    ...wholesalerCardTranslations.uz,
    ...productFormTranslations.uz,
    ...twoFactorTranslations.uz,
    ...staffTranslations.uz,
    ...accessTranslations.uz,
    ...operatorWorkspaceTranslations.uz,
    ...statusTranslations.uz,
    ...sharedUiTranslations.uz,
    ...inboundTranslations.uz,
    ...skuCellsTranslations.uz,
    ...warehouseTodayTranslations.uz,
    ...fulfillmentTranslations.uz,
    ...returnsTranslations.uz,
    ...wholesalerGateTranslations.uz,
    ...wholesalerPanelTranslations.uz,
    ...wholesalerProductsTranslations.uz,
    ...wholesalerOfferTranslations.uz,
    ...wholesalerProductCardTranslations.uz,
    ...wholesalerShipmentTranslations.uz,
    ...wholesalerShipmentCardTranslations.uz,
    ...wholesalerStockTranslations.uz,
    ...wholesalerProfileTranslations.uz,
    ...financeReconciliationTranslations.uz,
    ...adminIntegrationTranslations.uz,
    ...financeWithdrawalsTranslations.uz,
    ...financeAccountsTranslations.uz,
    ...financeSettlementsTranslations.uz,
    ...financeBonusReceiptsTranslations.uz,
    ...selfEmployedReviewTranslations.uz,
    ...financeTaxTranslations.uz,
    ...financePanelTranslations.uz,
    ...supervisorTranslations.uz,
    ...redListTranslations.uz,
    ...supervisorWorkspaceTranslations.uz,
    ...operatorProfileTranslations.uz,
    ...callsPagesTranslations.uz,
    ...fraudTranslations.uz,
    ...feeHoldTranslations.uz,
    ...adminSellersTranslations.uz,
    ...moderationListsTranslations.uz,
    ...blacklistTranslations.uz,
    ...sellerRulesTranslations.uz,
    ...operatorPhoneTranslations.uz,
    ...remoteWorkTranslations.uz,
    ...passwordLoginTranslations.uz,
    ...deviceBindingTranslations.uz,
    ...fraudSettingsTranslations.uz,
    ...sellerQualityTranslations.uz,
    ...integrationTranslations.uz,
    ...platformSettingsTranslations.uz,
    ...priceLevelsTranslations.uz,
    ...legalDocsTranslations.uz,
    ...sellerFinanceTranslations.uz,
    ...dashboardTranslations.uz,
    ...wholesalerPaymentsTranslations.uz,
    ...sellerLeadsTranslations.uz,
    ...wholesalerOrdersTranslations.uz,
    ...wholesalerAnalyticsTranslations.uz,
    ...complaintTranslations.uz,
    ...apiErrorTranslations.uz,
    ...supervisorReportTranslations.uz,
    ...deliveryTestTranslations.uz,
    ...elchiForecastTranslations.uz,
    ...operatorMarketTranslations.uz,
    ...shiftTranslations.uz,
    ...leadDistributionTranslations.uz,
    ...broadcastTranslations.uz,
    ...callEvaluationTranslations.uz,
    ...telephonyTranslations.uz,
    ...inventoryCountTranslations.uz,
    ...problemOrdersTranslations.uz,
    ...sellerAcademyTranslations.uz,
    ...adminAcademyTranslations.uz,
    ...siteContentTranslations.uz,
    ...sellerRatingTranslations.uz,
    ...telegramTranslations.uz,
    ...liveCallsTranslations.uz,
  },
  ru: {
    'common.search': 'Поиск...', 'common.save': 'Сохранить', 'common.cancel': 'Отмена',
    'common.add': 'Добавить', 'common.retry': 'Повторить', 'common.confirm': 'Подтвердить', 'common.back': 'Назад',
'common.unknown': 'Неизвестно',    'common.yes': 'Да', 'common.no': 'Нет', 'common.edit': 'Редактировать',
    'common.delete': 'Удалить', 'common.actions': 'Действия', 'common.status': 'Статус',
    'common.createdAt': 'Создано', 'common.updatedAt': 'Обновлено', 'common.details': 'Подробнее', 'common.clear': 'Очистить',
    'pagination.total': 'Всего: {total}', 'pagination.range': '{from}–{to} из {total}',
    'status.active': 'Активен', 'status.inactive': 'Неактивен', 'status.blocked': 'Заблокирован', 'status.hidden': 'Скрыт',
'status.new': 'Новый', 'status.confirmed': 'Подтверждён',
'status.shipped': 'В пути', 'status.delivered': 'Доставлен',
'status.low': 'Мало', 'status.draft': 'Черновик',
'status.paid': 'Оплачен', 'status.approved': 'Одобрен',
'status.partiallyFulfilled': 'Частично выполнен',
'status.refunded': 'Возвращён', 'status.archived': 'В архиве',
'status.shipmentCreated': 'Передан в доставку',
'status.onTheRoad': 'В пути', 'status.returned': 'Возвращён',
    'state.empty.title': 'Данных пока нет', 'state.empty.description': 'Добавьте первую запись, чтобы начать.',
    'state.error.title': 'Не удалось загрузить данные', 'state.error.description': 'Проверьте подключение к интернету и повторите попытку.',
    'state.forbidden.title': 'Раздел пока недоступен', 'state.forbidden.description': 'Раздел откроется после подтверждения магазина.',
'header.notifications': 'Уведомления',
'adminNav.sellerList': 'Продавцы',
    'adminNav.categories': 'Категории','adminNav.users': 'Пользователи',
    'nav.home': 'Главная','nav.profile': 'Мой профиль',
    'nav.products': 'Товары','nav.stock': 'Остатки',
    'nav.orders': 'Заказы','nav.settings': 'Настройки','users.password':'Пароль',...adminTranslations.ru,
    ...accountTranslations.ru,
    ...commerceTranslations.ru,
    ...storefrontTranslations.ru,
    ...adminOpsTranslations.ru,
    ...notificationTranslations.ru,
    ...shellTranslations.ru,
    ...foundationTranslations.ru,
    ...sellerAuthTranslations.ru,
    ...sellerHomeTranslations.ru,
    ...sellerProfileTranslations.ru,
    ...sellerStatsTranslations.ru,
    ...sellerOffersTranslations.ru,
    ...sellerOfferDetailTranslations.ru,
    ...adminProductsTranslations.ru,
    ...adminPriceTranslations.ru,
    ...operatorOrderTranslations.ru,
    ...operatorMultiTranslations.ru,
    ...adminUpsellTranslations.ru,
    ...softphoneTranslations.ru,
    ...adminLeadsTranslations.ru,
    ...ordersTranslations.ru,
    ...orderCardTranslations.ru,
    ...wholesalersTranslations.ru,
    ...wholesalerCardTranslations.ru,
    ...productFormTranslations.ru,
    ...twoFactorTranslations.ru,
    ...staffTranslations.ru,
    ...accessTranslations.ru,
    ...operatorWorkspaceTranslations.ru,
    ...statusTranslations.ru,
    ...sharedUiTranslations.ru,
    ...inboundTranslations.ru,
    ...skuCellsTranslations.ru,
    ...warehouseTodayTranslations.ru,
    ...fulfillmentTranslations.ru,
    ...returnsTranslations.ru,
    ...wholesalerGateTranslations.ru,
    ...wholesalerPanelTranslations.ru,
    ...wholesalerProductsTranslations.ru,
    ...wholesalerOfferTranslations.ru,
    ...wholesalerProductCardTranslations.ru,
    ...wholesalerShipmentTranslations.ru,
    ...wholesalerShipmentCardTranslations.ru,
    ...wholesalerStockTranslations.ru,
    ...wholesalerProfileTranslations.ru,
    ...financeReconciliationTranslations.ru,
    ...adminIntegrationTranslations.ru,
    ...financeWithdrawalsTranslations.ru,
    ...financeAccountsTranslations.ru,
    ...financeSettlementsTranslations.ru,
    ...financeBonusReceiptsTranslations.ru,
    ...selfEmployedReviewTranslations.ru,
    ...financeTaxTranslations.ru,
    ...financePanelTranslations.ru,
    ...supervisorTranslations.ru,
    ...redListTranslations.ru,
    ...supervisorWorkspaceTranslations.ru,
    ...operatorProfileTranslations.ru,
    ...callsPagesTranslations.ru,
    ...fraudTranslations.ru,
    ...feeHoldTranslations.ru,
    ...adminSellersTranslations.ru,
    ...moderationListsTranslations.ru,
    ...blacklistTranslations.ru,
    ...sellerRulesTranslations.ru,
    ...operatorPhoneTranslations.ru,
    ...remoteWorkTranslations.ru,
    ...passwordLoginTranslations.ru,
    ...deviceBindingTranslations.ru,
    ...fraudSettingsTranslations.ru,
    ...sellerQualityTranslations.ru,
    ...integrationTranslations.ru,
    ...platformSettingsTranslations.ru,
    ...priceLevelsTranslations.ru,
    ...legalDocsTranslations.ru,
    ...sellerFinanceTranslations.ru,
    ...dashboardTranslations.ru,
    ...wholesalerPaymentsTranslations.ru,
    ...sellerLeadsTranslations.ru,
    ...wholesalerOrdersTranslations.ru,
    ...wholesalerAnalyticsTranslations.ru,
    ...complaintTranslations.ru,
    ...apiErrorTranslations.ru,
    ...supervisorReportTranslations.ru,
    ...deliveryTestTranslations.ru,
    ...elchiForecastTranslations.ru,
    ...operatorMarketTranslations.ru,
    ...shiftTranslations.ru,
    ...leadDistributionTranslations.ru,
    ...broadcastTranslations.ru,
    ...callEvaluationTranslations.ru,
    ...telephonyTranslations.ru,
    ...inventoryCountTranslations.ru,
    ...problemOrdersTranslations.ru,
    ...sellerAcademyTranslations.ru,
    ...adminAcademyTranslations.ru,
    ...siteContentTranslations.ru,
    ...sellerRatingTranslations.ru,
    ...telegramTranslations.ru,
    ...liveCallsTranslations.ru,
  },
  en: {
    'common.search': 'Search...', 'common.save': 'Save', 'common.cancel': 'Cancel',
    'common.add': 'Add', 'common.retry': 'Retry', 'common.confirm': 'Confirm', 'common.back': 'Back',
'common.unknown': 'Unknown',    'common.yes': 'Yes', 'common.no': 'No', 'common.edit': 'Edit',
    'common.delete': 'Delete', 'common.actions': 'Actions', 'common.status': 'Status',
    'common.createdAt': 'Created', 'common.updatedAt': 'Updated', 'common.details': 'Details', 'common.clear': 'Clear',
    'pagination.total': '{total} total', 'pagination.range': '{from}–{to} of {total}',
    'status.active': 'Active', 'status.inactive': 'Inactive', 'status.blocked': 'Blocked', 'status.hidden': 'Hidden',
'status.new': 'New', 'status.confirmed': 'Confirmed',
'status.shipped': 'Shipped', 'status.delivered': 'Delivered',
'status.low': 'Low stock', 'status.draft': 'Draft',
'status.paid': 'Paid', 'status.approved': 'Approved',
'status.partiallyFulfilled': 'Partially fulfilled',
'status.refunded': 'Refunded', 'status.archived': 'Archived',
'status.shipmentCreated': 'Handed to delivery',
'status.onTheRoad': 'On the road', 'status.returned': 'Returned',
    'state.empty.title': 'No data yet', 'state.empty.description': 'Add the first record to get started.',
    'state.error.title': 'Could not load data', 'state.error.description': 'Check your internet connection and try again.',
    'state.forbidden.title': 'This section is unavailable', 'state.forbidden.description': 'This section will open after the store is approved.',
'header.notifications': 'Notifications',
'adminNav.sellerList': 'Sellers',
    'adminNav.categories': 'Categories','adminNav.users': 'Users',
    'nav.home': 'Dashboard','nav.profile': 'My profile',
    'nav.products': 'Products','nav.stock': 'Stock',
    'nav.orders': 'Orders','nav.settings': 'Settings','users.password':'Password',...adminTranslations.en,
    ...accountTranslations.en,
    ...commerceTranslations.en,
    ...storefrontTranslations.en,
    ...adminOpsTranslations.en,
    ...notificationTranslations.en,
    ...shellTranslations.en,
    ...foundationTranslations.en,
    ...sellerAuthTranslations.en,
    ...sellerHomeTranslations.en,
    ...sellerProfileTranslations.en,
    ...sellerStatsTranslations.en,
    ...sellerOffersTranslations.en,
    ...sellerOfferDetailTranslations.en,
    ...adminProductsTranslations.en,
    ...adminPriceTranslations.en,
    ...operatorOrderTranslations.en,
    ...operatorMultiTranslations.en,
    ...adminUpsellTranslations.en,
    ...softphoneTranslations.en,
    ...adminLeadsTranslations.en,
    ...ordersTranslations.en,
    ...orderCardTranslations.en,
    ...wholesalersTranslations.en,
    ...wholesalerCardTranslations.en,
    ...productFormTranslations.en,
    ...twoFactorTranslations.en,
    ...staffTranslations.en,
    ...accessTranslations.en,
    ...operatorWorkspaceTranslations.en,
    ...statusTranslations.en,
    ...sharedUiTranslations.en,
    ...inboundTranslations.en,
    ...skuCellsTranslations.en,
    ...warehouseTodayTranslations.en,
    ...fulfillmentTranslations.en,
    ...returnsTranslations.en,
    ...wholesalerGateTranslations.en,
    ...wholesalerPanelTranslations.en,
    ...wholesalerProductsTranslations.en,
    ...wholesalerOfferTranslations.en,
    ...wholesalerProductCardTranslations.en,
    ...wholesalerShipmentTranslations.en,
    ...wholesalerShipmentCardTranslations.en,
    ...wholesalerStockTranslations.en,
    ...wholesalerProfileTranslations.en,
    ...financeReconciliationTranslations.en,
    ...adminIntegrationTranslations.en,
    ...financeWithdrawalsTranslations.en,
    ...financeAccountsTranslations.en,
    ...financeSettlementsTranslations.en,
    ...financeBonusReceiptsTranslations.en,
    ...selfEmployedReviewTranslations.en,
    ...financeTaxTranslations.en,
    ...financePanelTranslations.en,
    ...supervisorTranslations.en,
    ...redListTranslations.en,
    ...supervisorWorkspaceTranslations.en,
    ...operatorProfileTranslations.en,
    ...callsPagesTranslations.en,
    ...fraudTranslations.en,
    ...feeHoldTranslations.en,
    ...adminSellersTranslations.en,
    ...moderationListsTranslations.en,
    ...blacklistTranslations.en,
    ...sellerRulesTranslations.en,
    ...operatorPhoneTranslations.en,
    ...remoteWorkTranslations.en,
    ...passwordLoginTranslations.en,
    ...deviceBindingTranslations.en,
    ...fraudSettingsTranslations.en,
    ...sellerQualityTranslations.en,
    ...integrationTranslations.en,
    ...platformSettingsTranslations.en,
    ...priceLevelsTranslations.en,
    ...legalDocsTranslations.en,
    ...sellerFinanceTranslations.en,
    ...dashboardTranslations.en,
    ...wholesalerPaymentsTranslations.en,
    ...sellerLeadsTranslations.en,
    ...wholesalerOrdersTranslations.en,
    ...wholesalerAnalyticsTranslations.en,
    ...complaintTranslations.en,
    ...apiErrorTranslations.en,
    ...supervisorReportTranslations.en,
    ...deliveryTestTranslations.en,
    ...elchiForecastTranslations.en,
    ...operatorMarketTranslations.en,
    ...shiftTranslations.en,
    ...leadDistributionTranslations.en,
    ...broadcastTranslations.en,
    ...callEvaluationTranslations.en,
    ...telephonyTranslations.en,
    ...inventoryCountTranslations.en,
    ...problemOrdersTranslations.en,
    ...sellerAcademyTranslations.en,
    ...adminAcademyTranslations.en,
    ...siteContentTranslations.en,
    ...sellerRatingTranslations.en,
    ...telegramTranslations.en,
    ...liveCallsTranslations.en,
  },
} as const satisfies Record<Language, Record<string, string>>;

export type TranslationKey = keyof typeof translations.uz;
