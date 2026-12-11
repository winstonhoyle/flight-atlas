import { useI18n } from "@/i18n/context";
import type { AnchorHTMLAttributes } from "react";
import styles from "./ExternalLink.module.css";

type ExternalLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "target" | "rel"> & {
  href: string;
};

/** A link that opens in a new tab, and tells screen readers so. */
export const ExternalLink = ({ className, children, ...props }: ExternalLinkProps) => {
  const { t } = useI18n();
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className={[styles.link, className].filter(Boolean).join(" ")}
      {...props}
    >
      {children}
      <span className={styles.srOnly}> {t("(opens in a new tab)")}</span>
    </a>
  );
};
