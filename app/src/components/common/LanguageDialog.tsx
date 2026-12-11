import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useI18n } from "@/i18n/context";
import { LOCALES, LOCALE_NAMES, LOCALE_TAGS, withLocale, type Locale } from "@/i18n/translate";
import styles from "./LanguageDialog.module.css";

type LanguageDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The current page without its language prefix, such as `/ATL/airline/DL`. */
  path: string;
};

type LanguageLinkProps = {
  locale: Locale;
  /** The current page without its language prefix, such as `/ATL/airline/DL`. */
  path: string;
  current?: boolean;
  className?: string;
};

/** The same page in another language, named in that language: a normal page load. */
export const LanguageLink = ({ locale, path, current, className }: LanguageLinkProps) => (
  <a
    href={withLocale(path, locale)}
    hrefLang={LOCALE_TAGS[locale]}
    lang={LOCALE_TAGS[locale]}
    aria-current={current ? "true" : undefined}
    className={className}
  >
    {LOCALE_NAMES[locale]}
  </a>
);

/** Each language is a link to the same page there, so the choice is a normal page load. */
export const LanguageDialog = ({ open, onClose, path }: LanguageDialogProps) => {
  const { t, locale } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} label={t("Language")}>
      <div className={styles.content}>
        <h2 className={styles.title}>{t("Language")}</h2>
        <ul className={styles.list}>
          {LOCALES.map((l) => (
            <li key={l}>
              <LanguageLink
                locale={l}
                path={path}
                current={l === locale}
                className={[styles.item, l === locale && styles.current].filter(Boolean).join(" ")}
              />
            </li>
          ))}
        </ul>
        <Button onClick={onClose} data-autofocus>
          {t("Close")}
        </Button>
      </div>
    </Dialog>
  );
};
