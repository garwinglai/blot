import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * Custom hook to fetch and manage business and branding data
 * Handles all business logic and database operations
 * Can be used across the app wherever business/branding data is needed
 */
export function useBusinessData() {
  const [businessData, setBusinessData] = useState({
    id: null,
    name: "",
    description: "",
    location: "",
  });
  const [brandingData, setBrandingData] = useState({
    colors: [],
    targetDemographics: "",
    targetLocations: "",
    valueProposition: "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);

  const supabase = createClient();

  // Fetch business and branding data
  const fetchBusinessData = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error("No user found");
      }

      // Fetch business profile with branding
      const { data, error: fetchError } = await supabase
        .from("business_profiles")
        .select(
          `
          id,
          business_name,
          business_description,
          business_location,
          branding (
            brand_colors,
            target_demographics,
            target_locations,
            value_proposition
          )
        `
        )
        .eq("user_id", user.id)
        .single();

      if (fetchError) {
        throw fetchError;
      }

      // Set business data
      setBusinessData({
        id: data.id,
        name: data.business_name || "",
        description: data.business_description || "",
        location: data.business_location || "",
      });

      // Set branding data
      if (data.branding) {
        const branding = Array.isArray(data.branding)
          ? data.branding[0]
          : data.branding;

        // Parse brand colors
        let parsedColors = [];
        if (branding.brand_colors) {
          try {
            parsedColors =
              typeof branding.brand_colors === "string"
                ? JSON.parse(branding.brand_colors)
                : branding.brand_colors;
            parsedColors = Array.isArray(parsedColors) ? parsedColors : [];
          } catch (e) {
            console.error("Error parsing brand colors:", e);
          }
        }

        setBrandingData({
          colors: parsedColors,
          targetDemographics: branding.target_demographics || "",
          targetLocations: branding.target_locations || "",
          valueProposition: branding.value_proposition || "",
        });
      }

      setIsLoading(false);
    } catch (err) {
      console.error("Error fetching business data:", err);
      setError(err.message || "Failed to fetch business data");
      setIsLoading(false);
    }
  };

  // Fetch on mount
  useEffect(() => {
    fetchBusinessData();
  }, []);

  // Update business info (local state)
  const updateBusinessInfo = (field, value) => {
    setBusinessData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Update branding info (local state)
  const updateBrandingInfo = (field, value) => {
    setBrandingData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Save all changes to database
  const saveAllData = async () => {
    setIsSaving(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error("No user found");
      }

      if (!businessData.id) {
        throw new Error("No business ID available");
      }

      // Update business profile
      const { error: businessError } = await supabase
        .from("business_profiles")
        .update({
          business_name: businessData.name,
          business_description: businessData.description,
          business_location: businessData.location,
          updated_at: new Date().toISOString(),
        })
        .eq("id", businessData.id);

      if (businessError) {
        throw businessError;
      }

      // Update branding
      const { error: brandingError } = await supabase.from("branding").upsert(
        {
          business_id: businessData.id,
          brand_colors: JSON.stringify(brandingData.colors),
          target_demographics: brandingData.targetDemographics,
          target_locations: brandingData.targetLocations,
          value_proposition: brandingData.valueProposition,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "business_id",
        }
      );

      if (brandingError) {
        throw brandingError;
      }

      console.log("✅ All data saved successfully");
      return { success: true };
    } catch (err) {
      console.error("❌ Error saving data:", err);
      return { success: false, error: err.message };
    } finally {
      setIsSaving(false);
    }
  };

  return {
    businessData,
    brandingData,
    isLoading,
    isSaving,
    error,
    refetch: fetchBusinessData,
    updateBusinessInfo,
    updateBrandingInfo,
    saveAllData,
  };
}

