import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../auth/model/authSlice';
import { isIndependentOperator } from './marketRules';

/** «Kabinetim» menyu bandi faqat YaTT operatorga (FE-57): shtatdagi operator menyusi o'zgarmaydi. */
export function useIndependentOperatorNav(): boolean {
  return isIndependentOperator(useAppSelector(selectAuthUser));
}
