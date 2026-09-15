"use client";

import { Button, Modal } from "@/components/ui";
import { useMetaAccounts } from "@/hooks";
import { pixelHealth } from "../pixelHealth";
import SettingRow from "./SettingRow";

/**
 * Everything about a healthy Meta connection, behind the card's one row.
 *
 * ⚠️ NO RECONNECT HERE, ON PURPOSE. A reconnect deletes and rebuilds every Meta row
 * and keeps only the default account and each account's pixel, so the pixel event
 * map, a Page picked in Blot and the Custom Audience terms flag are lost. It is
 * offered only when the connection has expired, and an expired connection gets its
 * own card with a Reconnect button (IntegrationCard), never this modal.
 *
 * ⚠️ Every action closes this first. The account and pixel dialogs are modals of
 * their own.
 */
export default function MetaSettingsModal({ open, onClose, integration, handlers }) {
  const { accounts } = useMetaAccounts();
  const row = integration.userIntegration || {};
  const metadata = row.metadata || {};
  const pixel = pixelHealth(metadata);
  const run = (handler) => () => { onClose(); handler?.(integration); };

  return (
    <Modal isOpen={open} onClose={onClose} title={integration.name} showCloseButton maxWidth="max-w-md">
      <ul className="rounded-lg border border-silver/50 divide-y divide-silver/40">
        <SettingRow label="Connected as">{row.platform_username || "Facebook"}</SettingRow>
        <SettingRow
          label="Default ad account"
          // With one account there is nothing to change it to.
          action={accounts.length > 1 ? "Change" : null}
          onAction={run(handlers.onSelectAccount)}
        >
          {metadata.ad_account_name || row.ad_account_id}
        </SettingRow>
        <SettingRow
          label="Default pixel"
          action={metadata.pixel_id ? "Change" : "Choose"}
          onAction={run(handlers.onSelectPixel)}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span className={`h-2 w-2 shrink-0 rounded-full ${pixel.dot}`} aria-hidden="true" />
            <span className="truncate">{metadata.pixel_name || "None selected"}</span>
            {pixel.label && <span className="shrink-0 text-slate">· {pixel.label}</span>}
          </span>
        </SettingRow>
      </ul>
      <Button variant="danger-subtle" className="mt-4 -ml-3" onClick={run(handlers.onDisconnect)}>
        Disconnect
      </Button>
    </Modal>
  );
}
