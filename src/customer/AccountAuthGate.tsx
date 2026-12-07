import { EntryAccessGate } from '../components/EntryAccessGate';
import type { PublicUser } from '../lib/auth';
import type { ProductPublicView } from '../lib/types';

interface AccountAuthGateProps {
  pendingProduct: ProductPublicView | null;
  pendingGeneralContact?: boolean;
  resetTokenFromUrl: string | null;
  liveMailConfigured?: boolean;
  onAuthSuccess: (user: PublicUser, token: string) => void;
  onClearUrlTokens?: () => void;
}

export function AccountAuthGate({
  pendingGeneralContact,
  resetTokenFromUrl,
  onAuthSuccess,
  onClearUrlTokens,
}: AccountAuthGateProps) {
  return (
    <EntryAccessGate
      inline
      initialRole={pendingGeneralContact ? 'guest' : 'customer'}
      resetTokenFromUrl={resetTokenFromUrl}
      onAuthSuccess={(user, token) => onAuthSuccess(user, token)}
      onClearUrlTokens={onClearUrlTokens}
    />
  );
}
