import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { AuthLayout } from '../../shared/ui/AuthLayout/AuthLayout';
import styles from '../../shared/ui/AuthLayout/authForm.module.css';
import { LoginMethods } from '../LoginPage/components/LoginMethods/LoginMethods';

/**
 * Ro'yxat yopiq (FE-107): SMS kod bilan kirish o'chiq — sotuvchi, optovik va YaTT operator o'zi ro'yxatdan o'tmaydi,
 * hisobni platforma administratori ochadi. Eski havola yoki xatcho'p bilan kelgan — sabab va kirish sahifasiga yo'l.
 * Chizilgan taxta yo'q: umumiy-kirish uslubida (yon blokda kirish usullari, o'ngda qisqa matn va tugma).
 */
export default function RegistrationClosedPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <AuthLayout centered renderAside={(tone, brand) => <LoginMethods tone={tone} brand={brand} active="seller" smsLogin={false} />}>
      <section className={styles.form} aria-labelledby="registration-closed-title" data-testid="registration-closed">
        <div className={styles.lead}>
          <h1 id="registration-closed-title" className={styles.title}>{t('pwl.regClosedTitle')}</h1>
          <p>{t('pwl.regClosedText')}</p>
        </div>
        <Button className={styles.submit} type="primary" size="large" block onClick={() => void navigate('/login')}>
          {t('pwl.regClosedLogin')}
        </Button>
      </section>
    </AuthLayout>
  );
}
