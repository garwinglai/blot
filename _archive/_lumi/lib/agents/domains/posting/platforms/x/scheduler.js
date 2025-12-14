/**
 * X Post Scheduler
 * 
 * Generates actual post schedule from plan with approved content.
 * Handles three types: immediate, specific_dates, recurring.
 */

/**
 * Generate post schedule from plan and required info
 * @param {Object} plan - The plan with approved posts
 * @param {Object} requiredInfo - The scheduling requirements
 * @returns {Array} Array of scheduled posts
 */
export function generatePostSchedule(plan, requiredInfo) {
  console.log("Generating post schedule from plan and requiredInfo");

  const posts = [];
  const goal = requiredInfo.contentGoal || "engage_audience";
  const audience = requiredInfo.targetAudience || "potential customers";
  const scheduleType = requiredInfo.scheduleType;
  
  // Use the actual approved posts from the plan
  const approvedPosts = plan.posts || [];
  
  if (approvedPosts.length === 0) {
    console.error("⚠️ No approved posts found in plan!");
    return posts;
  }

  // 1. IMMEDIATE POSTING - Post right now
  if (scheduleType === "immediate") {
    console.log("Generating immediate posts");
    const count = requiredInfo.immediateCount || 1;
    const now = new Date();

    for (let i = 0; i < count && i < approvedPosts.length; i++) {
      // Space out immediate posts by 1 minute each
      const postDate = new Date(now.getTime() + i * 60000);
      posts.push({
        content: approvedPosts[i].content,
        scheduledFor: postDate.toISOString(),
        goal,
        audience,
      });
    }

    console.log(`Generated ${posts.length} immediate posts with approved content`);
    return posts;
  }

  // 2. SPECIFIC DATES - Post at exact dates/times
  if (scheduleType === "specific_dates") {
    console.log("Generating posts for specific dates");
    const specificDates = requiredInfo.specificDates || [];

    specificDates.forEach((dateStr, index) => {
      if (index < approvedPosts.length) {
        posts.push({
          content: approvedPosts[index].content,
          scheduledFor: dateStr,
          goal,
          audience,
        });
      }
    });

    console.log(`Generated ${posts.length} posts for specific dates with approved content`);
    return posts;
  }

  // 3. RECURRING SCHEDULE - Repeat pattern
  if (scheduleType === "recurring") {
    console.log("Generating recurring posts");
    const pattern = requiredInfo.recurringPattern;
    const volume = pattern.volume || 1;
    const startDate = new Date(requiredInfo.startDate);
    const endDate = requiredInfo.endDate ? new Date(requiredInfo.endDate) : null;

    // Parse time from pattern (24-hour format like "14:00")
    const [hours, minutes] = pattern.time.split(":").map(Number);

    if (pattern.frequency === "daily") {
      let currentDate = new Date(startDate);
      currentDate.setHours(hours, minutes, 0, 0);

      let postIndex = 0;
      for (let i = 0; i < 28; i++) {
        if (endDate && currentDate > endDate) break;

        if (pattern.days.includes(currentDate.getDay())) {
          posts.push({
            content: approvedPosts[postIndex % approvedPosts.length].content,
            scheduledFor: currentDate.toISOString(),
            goal,
            audience,
          });
          postIndex++;
        }

        currentDate = new Date(currentDate);
        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else if (pattern.frequency === "weekly") {
      const targetDays = pattern.days;
      let currentDate = new Date(startDate);
      let postsGenerated = 0;
      const maxPosts = volume * 12;

      while (postsGenerated < maxPosts) {
        if (endDate && currentDate > endDate) break;

        const currentDay = currentDate.getDay();
        if (targetDays.includes(currentDay)) {
          const postDate = new Date(currentDate);
          postDate.setHours(hours, minutes, 0, 0);

          posts.push({
            content: approvedPosts[postsGenerated % approvedPosts.length].content,
            scheduledFor: postDate.toISOString(),
            goal,
            audience,
          });

          postsGenerated++;
        }

        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else if (pattern.frequency === "monthly") {
      let currentDate = new Date(startDate);
      const dayOfMonth = startDate.getDate();

      for (let i = 0; i < 12; i++) {
        if (endDate && currentDate > endDate) break;

        const postDate = new Date(
          currentDate.getFullYear(),
          currentDate.getMonth() + i,
          dayOfMonth,
          hours,
          minutes,
          0,
          0
        );

        posts.push({
          content: approvedPosts[i % approvedPosts.length].content,
          scheduledFor: postDate.toISOString(),
          goal,
          audience,
        });
      }
    }

    console.log(`Generated ${posts.length} recurring posts with approved content`);
    return posts;
  }

  console.log("Warning: Unknown schedule type, no posts generated");
  return posts;
}

