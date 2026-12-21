import { Eye as EyeOutlined, EyeOff as EyeInvisibleOutlined } from 'lucide-react';
import { Input } from 'antd';
import type { ComponentProps } from 'react';
import { useTranslation } from '../../i18n/useTranslation';

type PasswordInputProps = ComponentProps<typeof Input.Password>;

export function PasswordInput(props: PasswordInputProps) {
  const { t } = useTranslation();
  return (
    <Input.Password
      {...props}
      iconRender={(visible) =>
        visible ? (
          <span title={t('password.hide')}>
            <EyeOutlined aria-hidden />
          </span>
        ) : (
          <span title={t('password.show')}>
            <EyeInvisibleOutlined aria-hidden />
          </span>
        )
      }
    />
  );
}
