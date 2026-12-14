import { CONFIG } from '../config';
import { t } from '../i18n/es';

/** mailto link of the «¡Quiero DeStress 2.0!» button: recipient, subject and body from the brief. */
export const wishlistMailto = () =>
  `mailto:${CONFIG.contact.email}?subject=${encodeURIComponent(t.congrats.mailSubject)}&body=${encodeURIComponent(t.congrats.mailBody)}`;

export type ShareOutcome = 'shared' | 'copied' | 'manual';

type ShareNavigator = {
  share?: (data: ShareData) => Promise<void>;
  clipboard?: { writeText(text: string): Promise<void> };
};

/**
 * Native share sheet when the browser has one; otherwise copies the link;
 * if copying fails too, the caller shows the link to copy by hand.
 */
export async function shareDeStress(nav: ShareNavigator, url: string): Promise<ShareOutcome> {
  if (nav.share) {
    try {
      await nav.share({ title: t.app.name, text: t.app.slogan, url });
    } catch {
      // Closing the share sheet is not an error.
    }
    return 'shared';
  }
  if (!nav.clipboard) return 'manual';
  try {
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'manual';
  }
}
