import { useQueryClient } from '@tanstack/react-query';
import { Component, useCallback, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { LoadError } from '../LoadError/LoadError';
import { reloadAfterChunkError } from './chunkReload';

interface ContentErrorBoundaryProps {
  /** Manzil: boshqa sahifaga o'tilganda xato holati o'zi tozalanadi. */
  resetKey: string;
  children: ReactNode;
}

interface ContentErrorBoundaryState {
  error: Error | null;
  resetKey: string;
}

/**
 * Sahifa (panel mazmuni) ichidagi kutilmagan render xatosi — faqat mazmun joyida dizayndagi xato holati
 * (umumiy-xato-yuklanish: «sahifa karkasi joyida qoladi»): menyu, yuqori qator va qo'ng'iroqcha ishlayveradi,
 * «Qayta urinish» sahifani qaytadan chizadi, boshqa bo'limga o'tish ham xatoni tozalaydi. Global `ErrorBoundary`
 * — oxirgi chora (karkasning o'zi yiqilsa).
 */
export class ContentErrorBoundary extends Component<ContentErrorBoundaryProps, ContentErrorBoundaryState> {
  state: ContentErrorBoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<ContentErrorBoundaryState> {
    return { error };
  }

  static getDerivedStateFromProps(props: ContentErrorBoundaryProps, state: ContentErrorBoundaryState): Partial<ContentErrorBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Konsol — brauzerdagi yagona diagnostika kanali; xatoni yutib yubormaymiz.
    console.error('Sahifani chizishda kutilmagan xato:', error, info.componentStack);
    // Lazy sahifa chunki deploydan keyin topilmasa — global chegaradagidek bir marta qayta yuklanadi.
    reloadAfterChunkError(error);
  }

  private readonly handleRetry = () => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    return error ? <ContentErrorState error={error} onRetry={this.handleRetry} /> : this.props.children;
  }
}

function ContentErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  // Yiqilgan sahifaning keshdagi javobi (kuzatuvchisi qolmagan) olib tashlanadi: qayta urinishda ma'lumot serverdan
  // yangidan olinadi — o'sha javob bilan darhol yana yiqilmaydi.
  const retry = useCallback(() => {
    client.removeQueries({ type: 'inactive' });
    onRetry();
  }, [client, onRetry]);
  return <LoadError variant="page" error={error} onRetry={retry} text={t('loadError.renderText')} />;
}
