import ProfileField from "./ProfileField";

export default function ProfileCard({ user }) {
  const fields = [
    { label: "Email", value: user.email },
    { label: "User ID", value: user.id, mono: true },
    {
      label: "Created at",
      value: user.created_at
        ? new Date(user.created_at).toLocaleDateString()
        : null,
    },
    {
      label: "Last log in",
      value: user.last_sign_in_at
        ? new Date(user.last_sign_in_at).toLocaleString()
        : null,
    },
  ];

  // Add provider field if available
  if (user.app_metadata) {
    fields.push({
      label: "Provider",
      value: user.app_metadata.provider || "email",
    });
  }

  return (
    <div className="max-w-sm">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Account details</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        <div className="space-y-6">
          {fields.map((field, index) => (
            <ProfileField
              key={index}
              label={field.label}
              value={field.value}
              mono={field.mono}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
