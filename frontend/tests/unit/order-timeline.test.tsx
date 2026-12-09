// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { OrderTimeline } from "@/features/orders/order-timeline";
import type { OrderEventDto, ShipmentEventDto } from "@/lib/auth-types";

afterEach(() => {
  cleanup();
});

function makeEvent(
  id: string,
  toStatus: string,
  createdAt: string,
  actorRole = "ADMIN",
  note: string | null = null
): OrderEventDto {
  return {
    id,
    shipmentId: "ship-1",
    orderItemId: "item-1",
    type: toStatus === "PENDING_PAYMENT" ? "ORDER_PLACED" : "SHIPMENT_STATUS_CHANGED",
    fromStatus: null,
    toStatus,
    actorId: "u-1",
    actorRole,
    note,
    createdAt,
  };
}

describe("OrderTimeline active tracking indicator", () => {
  it("highlights the latest chronological milestone (DELIVERED) instead of staying stuck on PENDING PAYMENT", () => {
    const events: OrderEventDto[] = [
      makeEvent("ev-1", "PENDING_PAYMENT", "2026-12-10T00:34:00Z", "CUSTOMER"),
      makeEvent("ev-2", "PAID", "2026-12-10T00:36:00Z", "SYSTEM"),
      makeEvent("ev-3", "ACCEPTED", "2026-12-10T00:37:00Z", "ADMIN"),
      makeEvent("ev-4", "PREPARING", "2026-12-10T00:37:30Z", "ADMIN"),
      makeEvent("ev-5", "DISPATCHED", "2026-12-10T00:38:00Z", "ADMIN"),
      makeEvent("ev-6", "DELIVERED", "2026-12-10T00:38:45Z", "ADMIN"),
    ];

    render(
      <OrderTimeline
        events={events}
        shipments={[{ id: "ship-1", status: "DELIVERED", trackingRef: "09182726354" }]}
      />
    );

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(6);

    // Earliest PENDING PAYMENT step must NOT hold aria-current="step" or active clay dot
    expect(listItems[0]?.getAttribute("aria-current")).toBeNull();
    const pendingDot = listItems[0]?.querySelector("span[aria-hidden='true']");
    expect(pendingDot?.className).toContain("bg-[var(--forest)]");
    expect(pendingDot?.className).not.toContain("bg-[var(--clay)]");

    // Final DELIVERED step must hold aria-current="step" and completed green indicator
    expect(listItems[5]?.getAttribute("aria-current")).toBe("step");
    expect(listItems[5]?.textContent).toContain("DELIVERED");
    const deliveredDot = listItems[5]?.querySelector("span[aria-hidden='true']");
    expect(deliveredDot?.className).toContain("bg-[var(--green)]");
  });

  it("sorts out-of-order and same-timestamp events chronologically and highlights the true latest step", () => {
    const events: OrderEventDto[] = [
      makeEvent("ev-disp", "DISPATCHED", "2026-12-10T00:38:00Z", "ADMIN"),
      makeEvent("ev-pend", "PENDING_PAYMENT", "2026-12-10T00:34:00Z", "CUSTOMER"),
      makeEvent("ev-prep", "PREPARING", "2026-12-10T00:38:00Z", "ADMIN"),
    ];

    render(<OrderTimeline events={events} variant="seller" />);

    const listItems = screen.getAllByRole("listitem");
    expect(listItems[0]?.textContent).toContain("PENDING PAYMENT");
    expect(listItems[1]?.textContent).toContain("PREPARING");
    expect(listItems[2]?.textContent).toContain("DISPATCHED");
    expect(listItems[0]?.getAttribute("aria-current")).toBeNull();
    expect(listItems[2]?.getAttribute("aria-current")).toBe("step");
    const latestDot = listItems[2]?.querySelector("span[aria-hidden='true']");
    expect(latestDot?.className).toContain("bg-[var(--seller-accent)]");
  });

  it("highlights the latest entry in shipment fallbackEvents as well", () => {
    const shipmentEvents: ShipmentEventDto[] = [
      { id: "se-1", status: "PENDING", actorId: null, createdAt: "2026-12-10T00:36:00Z", note: "Awaiting seller" },
      { id: "se-2", status: "DISPATCHED", actorId: "u-admin", createdAt: "2026-12-10T00:38:00Z", note: "On the way" },
    ];

    render(
      <OrderTimeline
        events={[]}
        shipments={[{ id: "ship-1", status: "DISPATCHED", events: shipmentEvents }]}
      />
    );

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(2);
    expect(listItems[0]?.getAttribute("aria-current")).toBeNull();
    expect(listItems[1]?.getAttribute("aria-current")).toBe("step");
    const latestDot = listItems[1]?.querySelector("span[aria-hidden='true']");
    expect(latestDot?.className).toContain("bg-[var(--clay)]");
  });
});
