import { getRequestConfig } from 'next-intl/server';
import { getMessages, isSupportedLocale } from '@safeher/i18n';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = requested && isSupportedLocale(requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: getMessages(locale),
  };
});
