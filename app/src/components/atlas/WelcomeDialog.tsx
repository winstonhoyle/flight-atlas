import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ExternalLink } from "@/components/common/ExternalLink";
import { LanguageLink } from "@/components/common/LanguageDialog";
import { useI18n } from "@/i18n/context";
import { rich } from "@/i18n/rich";
import { LOCALES } from "@/i18n/translate";
import { blogHref } from "@/utils/blog";
import styles from "./WelcomeDialog.module.css";

type WelcomeDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The current page without its language prefix, for the language links. */
  path: string;
};

export const WelcomeDialog = ({ open, onClose, path }: WelcomeDialogProps) => {
  const { t, href, locale } = useI18n();
  const blog = blogHref();
  const pages = [
    [href("/airports"), t("All airports")],
    [href("/airlines"), t("All airlines")],
    [href("/rankings"), t("Airport rankings")],
    ...(blog ? [[blog, t("Blog")]] : []),
  ];
  return (
    <Dialog open={open} onClose={onClose} label={t("Welcome to Flight Atlas")} size="medium">
      <div className={styles.content}>
        <h2 className={styles.title}>
          <img src="/logo-mark.svg" alt="" width={40} height={40} />
          {t("Welcome to Flight Atlas")}
        </h2>
        <p className={styles.lede}>
          {t("Every direct flight route between airports in the Americas, on a map.")}{" "}
          {rich(
            t(
              "Routes come from Wikipedia. Gray airports have pages the scraper couldn’t read; see the {problems}.",
            ),
            { problems: <a href={href("/errors")}>{t("data problems")}</a> },
          )}
        </p>
        <div className={styles.groups}>
          <nav aria-labelledby="welcome-explore">
            <h3 id="welcome-explore">{t("Explore")}</h3>
            <ul>
              {pages.map(([to, label]) => (
                <li key={to}>
                  <a href={to}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-labelledby="welcome-data">
            <h3 id="welcome-data">{t("Use the data")}</h3>
            <ul>
              <li>
                <a href="/docs">{t("API docs")}</a>
              </li>
              <li>
                <ExternalLink href="https://github.com/winstonhoyle/flight-atlas">
                  GitHub
                </ExternalLink>
              </li>
            </ul>
          </nav>
        </div>
        <div className={styles.bar}>
          <ul className={styles.languages} aria-label={t("Language")}>
            {LOCALES.filter((l) => l !== locale).map((l) => (
              <li key={l}>
                <LanguageLink locale={l} path={path} />
              </li>
            ))}
          </ul>
          <div className={styles.end}>
            <p className={styles.credit}>
              {rich(t("Made by {author}."), {
                author: <ExternalLink href="https://winstonhoyle.com">Winston Hoyle</ExternalLink>,
              })}
            </p>
            <Button onClick={onClose} data-autofocus>
              {t("Close")}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
};
