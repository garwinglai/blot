/**
 * Mock campaign data for UI development
 * Replace with real API data when backend is ready
 */

export const MOCK_CAMPAIGNS = [
  {
    id: "camp_1",
    name: "Summer Sale 2026",
    objective: "Conversions",
    status: "Active",
    dailyBudget: 5000, // cents
    lifetimeBudget: null,
    startTime: "2026-01-15T00:00:00Z",
    endTime: "2026-02-15T00:00:00Z",
    insights: {
      spend: 12450, // cents
      impressions: 45230,
      clicks: 1205,
      ctr: 2.66,
      conversions: 89,
      costPerResult: 140,
    },
  },
  {
    id: "camp_2",
    name: "Brand Awareness Q1",
    objective: "Awareness",
    status: "Active",
    dailyBudget: 2500,
    lifetimeBudget: null,
    startTime: "2026-01-01T00:00:00Z",
    endTime: null,
    insights: {
      spend: 8920,
      impressions: 125400,
      clicks: 3210,
      ctr: 2.56,
      conversions: 0,
      costPerResult: 0,
    },
  },
  {
    id: "camp_3",
    name: "Product Launch - Widget Pro",
    objective: "Traffic",
    status: "Paused",
    dailyBudget: 10000,
    lifetimeBudget: null,
    startTime: "2026-01-10T00:00:00Z",
    endTime: null,
    insights: {
      spend: 35200,
      impressions: 89000,
      clicks: 4520,
      ctr: 5.08,
      conversions: 156,
      costPerResult: 226,
    },
  },
  {
    id: "camp_4",
    name: "Retargeting - Cart Abandoners",
    objective: "Conversions",
    status: "Draft",
    dailyBudget: 3000,
    lifetimeBudget: null,
    startTime: null,
    endTime: null,
    insights: {
      spend: 0,
      impressions: 0,
      clicks: 0,
      ctr: 0,
      conversions: 0,
      costPerResult: 0,
    },
  },
  {
    id: "camp_5",
    name: "Newsletter Signups",
    objective: "Lead Generation",
    status: "Active",
    dailyBudget: 1500,
    lifetimeBudget: null,
    startTime: "2026-01-20T00:00:00Z",
    endTime: null,
    insights: {
      spend: 4560,
      impressions: 32100,
      clicks: 890,
      ctr: 2.77,
      conversions: 234,
      costPerResult: 19,
    },
  },
];
