import styles from "./display/display.module.css";

export default function DisplayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.viewport} data-theme="dark">
      {children}
    </div>
  );
}
