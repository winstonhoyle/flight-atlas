import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useI18n } from "@/i18n/context";
import styles from "./ListDialog.module.css";

type ListDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The page's text from the build. It stays in the closed dialog, for search engines. */
  text: HTMLElement;
};

export const ListDialog = ({ open, onClose, text }: ListDialogProps) => {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      label={text.querySelector("h2")?.textContent ?? t("List view")}
      size="wide"
    >
      <div className={styles.text} ref={(node) => node?.append(text)} />
      <div className={styles.actions}>
        <Button onClick={onClose} data-autofocus>
          {t("Close")}
        </Button>
      </div>
    </Dialog>
  );
};
