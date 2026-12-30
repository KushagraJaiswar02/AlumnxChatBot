import {
  accountStatus,
  analytics,
  auditEntry,
  changeAccountStatus,
  dateFilter,
  managedAccount,
  profile,
  recommendModeration,
  usageBreakdown,
  usageBreakdownQuery,
} from "@alumnx/shared";
import { request } from "./chat-api";

export type Analytics = ReturnType<typeof analytics.parse>;
export type UsageTotals = Analytics["usage"];
export type DateRange = ReturnType<typeof dateFilter.parse>;
export type UsageRow = ReturnType<typeof usageBreakdown.parse>[number];
export type UsageGroup = ReturnType<typeof usageBreakdownQuery.parse>["by"];
export type ManagedAccount = ReturnType<typeof managedAccount.parse>;
export type AccountStatus = ReturnType<typeof accountStatus.parse>;
export type ModerationAction = ReturnType<
  typeof recommendModeration.parse
>["action"];
export type AuditEntry = ReturnType<typeof auditEntry.parse>;
export type DashboardApi = ReturnType<typeof createDashboardApi>;

const recordedResponse = {
  safeParse(data: unknown) {
    return typeof data === "object" &&
      data !== null &&
      "recorded" in data &&
      data.recorded === true
      ? { success: true as const, data: { recorded: true } }
      : { success: false as const };
  },
};

function accountPath(accountId: string, resource: string) {
  return (
    "/api/admin/accounts/" + encodeURIComponent(accountId) + "/" + resource
  );
}

export function createDashboardApi(accessToken: string) {
  return {
    overview(range: DateRange, signal?: AbortSignal) {
      const query = new URLSearchParams(dateFilter.parse(range));
      return request(
        "/api/analytics/overview?" + query,
        accessToken,
        analytics,
        { signal },
      );
    },
    usage(range: DateRange, by: UsageGroup, signal?: AbortSignal) {
      const query = new URLSearchParams(
        usageBreakdownQuery.parse({ ...range, by }),
      );
      return request(
        "/api/analytics/usage?" + query,
        accessToken,
        usageBreakdown,
        { signal },
      );
    },
    accounts(signal?: AbortSignal) {
      return request(
        "/api/admin/accounts",
        accessToken,
        managedAccount.array(),
        { signal },
      );
    },
    recommend(accountId: string, action: ModerationAction, reason: string) {
      return request(
        accountPath(accountId, "recommendations"),
        accessToken,
        recordedResponse,
        { body: recommendModeration.parse({ action, reason }) },
      );
    },
    changeStatus(accountId: string, status: AccountStatus, reason: string) {
      return request(
        accountPath(accountId, "status"),
        accessToken,
        managedAccount,
        {
          method: "PATCH",
          body: changeAccountStatus.parse({ status, reason }),
        },
      );
    },
    inviteStaff(email: string) {
      return request("/api/admin/staff/invitations", accessToken, profile, {
        body: { email },
      });
    },
    moderation(signal?: AbortSignal) {
      return request("/api/admin/moderation", accessToken, auditEntry.array(), {
        signal,
      });
    },
    audit(signal?: AbortSignal) {
      return request("/api/admin/audit", accessToken, auditEntry.array(), {
        signal,
      });
    },
  };
}
