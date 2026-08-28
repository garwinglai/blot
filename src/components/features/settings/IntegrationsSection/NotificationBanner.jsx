const STYLES = {
  warning: "bg-apricot/10 text-apricot border-apricot/20",
  error: "bg-apricot/10 text-apricot-deep border-apricot/30",
  info: "bg-plum/10 text-plum border-plum/20",
};

export default function NotificationBanner({ notification }) {
  if (!notification) return null;

  return (
    <div className={`mb-4 px-4 py-3 rounded-md text-sm flex items-center gap-2 border ${STYLES[notification.type] || STYLES.info}`}>
      {notification.type === "warning" && <WarningIcon />}
      {notification.message}
    </div>
  );
}

function WarningIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  );
}
