import type { components } from '../../../generated/api-types';
import type { CabinetSettlement, CabinetSettlementAct } from '../../wholesalerCabinet/model/cabinetTypes';

type Schemas = components['schemas'];

/**
 * Moliya: optoviklar bilan haftalik hisob-kitob (FE-51, MOL-7) — BE-33 `admin/finance/settlements` va BE-46
 * `admin/finance/act-responses` (backend dev be908a7). Akt shakli optovik kabinetidagi bilan bir xil (`WholesalerSettlementDto`,
 * `WholesalerActDto`) — summa formulasi va holat belgisi ham bitta (`payoutOf`, `actView`), mezon 1.
 */
export type SettlementStatus = Schemas['WholesalerSettlementDto']['status'];

/**
 * Ro'yxat qatori. `wholesalerName` — taklif (docs/api-taklif/fe-51-moliya-optovik-hisob.md §1): backend hozir faqat
 * `wholesalerId` beradi, moliya roli optoviklar ro'yxatini o'qiy olmaydi.
 */
export type FinanceSettlement = CabinetSettlement & { wholesalerName?: string | null };

/** `GET /admin/finance/act-responses/acts/{id}`: akt qatorlari bilan, optovik qabuli va e'tirozlar. */
export type FinanceAct = CabinetSettlementAct;
export type FinanceActItem = FinanceAct['settlement']['items'][number];

export type FinanceDispute = Schemas['SettlementDisputeDto'];
export type SettlementSettings = Schemas['SettlementSettingsDto'];
/** Sozlama qiymatlari — izohsiz (formadan o'zgargan maydonlar). */
export type SettlementSettingsValues = Omit<Schemas['UpdateSettlementSettingsDto'], 'comment'>;
/**
 * `PUT …/settings` tanasi: backend b0e9ab7 (BE-27) dan izoh majburiy (3–500 belgi, auditga). Frontend kontrakti hali
 * eski — maydon shu yerda qo'shilgan; kontrakt yangilansa ham tip o'zgarmaydi.
 */
export type SettlementSettingsInput = SettlementSettingsValues & { comment: string };
export type SettlementRunResult = Schemas['SettlementRunResultDto'];

export interface SettlementListParams {
  status?: SettlementStatus;
  periodEnd?: string;
  wholesalerId?: string;
  page: number;
  limit: number;
}

export interface SettlementPage {
  items: FinanceSettlement[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Yuklab olingan bank fayli: qatorlar soni va summasi fayl matnidan sanaladi (TC3). */
export interface BankFileResult {
  fileName: string;
  rows: number;
  total: number;
  numbers: string[];
}
