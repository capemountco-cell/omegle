// Global wallet sheets. Mounted once by <WalletProvider>'s consumer near
// the app root so any component can call openWallet()/openPaywall().
import { useWallet } from "@/state/WalletProvider";
import { WalletSheet } from "@/components/chat/WalletSheet";
import { InsufficientCoinsSheet } from "@/components/chat/InsufficientCoinsSheet";

export function WalletSheets() {
  const { _sheetState: sheet, _closeSheet: close } = useWallet();
  return (
    <>
      <WalletSheet open={sheet.kind === "wallet"} onClose={close} />
      <InsufficientCoinsSheet
        open={sheet.kind === "paywall"}
        actionLabel={sheet.kind === "paywall" ? sheet.actionLabel : ""}
        required={sheet.kind === "paywall" ? sheet.required : 0}
        onClose={close}
      />
    </>
  );
}
