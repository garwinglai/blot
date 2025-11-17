/**
 * Subscription Plan Constants
 * These match the limits defined in the database migration
 */

export const PLAN_LIMITS = {
  free: 1000,
  starter: 10000,
  pro: 50000,
  business: 200000,
};

export const PLAN_PRICES = {
  free: 0,
  starter: 19,
  pro: 49,
  business: 149,
};

export const PLAN_NAMES = {
  free: "Free",
  starter: "Starter",
  pro: "Pro",
  business: "Business",
};

export const PLAN_DESCRIPTIONS = {
  free: "Perfect for trying out Blot",
  starter: "Great for individuals and small projects",
  pro: "Ideal for growing businesses",
  business: "For teams and high-volume usage",
};

export const PLAN_FEATURES = {
  free: [
    "1,000 tokens/month",
    "Basic features",
    "Community support",
  ],
  starter: [
    "10,000 tokens/month",
    "All features included",
    "Unlimited campaigns",
    "Email support",
  ],
  pro: [
    "50,000 tokens/month",
    "All features included",
    "Unlimited campaigns",
    "Priority support",
    "Advanced analytics",
  ],
  business: [
    "200,000 tokens/month",
    "All features included",
    "Unlimited campaigns",
    "Dedicated support",
    "Advanced analytics",
    "Team collaboration",
  ],
};

// All available plans (excluding free for upgrade options)
export const PAID_PLANS = ["starter", "pro", "business"];

// Plan order for display
export const PLAN_ORDER = ["free", "starter", "pro", "business"];

