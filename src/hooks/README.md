# Hooks

Organized by domain per ARCHITECTURE.md. Import from `@/hooks`:

```js
import { useUser, useChat } from "@/hooks";
```

## Structure

| Folder | Hooks | Purpose |
|--------|-------|---------|
| `auth/` | useUser, useGoogleAuth, useEmailAuth | Authentication |
| `chat/` | useChat, useConversations | Home chat & conversations |
| `brand/` | useBrandKit, useAssets | Brand kit & assets |
| `meta/` | useMetaAccounts, useMetaCampaigns, etc. | Meta Marketing API |
| `ads/` | useAds, useAd, useAdLayers, useAdEditor, useAdHistory | Generated ads |
| `leads/` | useLeads, createLeadSearch, deleteLead, etc. | Lead outreach |
| `integrations/` | useIntegrations | Connected integrations |
| `actions/` | useExecuteBlotAction | Blot approval/campaign actions |
| `ui/` | useClickOutside, useDropdown, useTypewriter, useExpandable | UI utilities |
| `utils/` | useAutoSave | Generic utilities |
