import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useUiStore } from '@/stores/uiStore';

/**
 * App-wide toaster. Sonner renders its own `aria-live="polite"` region, so
 * toasts are announced by screen readers.
 */
export function Toaster(props: ToasterProps) {
  const theme = useUiStore((s) => s.theme);
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      closeButton
      richColors
      containerAriaLabel="Notifications"
      {...props}
    />
  );
}
