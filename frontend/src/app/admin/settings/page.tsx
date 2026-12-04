import { DeliveryZonesManager } from "@/features/admin/delivery-zones-manager";
import { SettingsManager } from "@/features/admin/settings-manager";

export default function AdminSettingsPage() {
  return (
    <div className="space-y-10">
      <SettingsManager />
      <DeliveryZonesManager />
    </div>
  );
}
