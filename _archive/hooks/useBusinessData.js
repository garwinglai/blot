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

        // Parse brand colors (stored as array of objects with hex and role)
        let colorObjects = [];
        if (branding.brand_colors) {
          try {
            let colorData =
              typeof branding.brand_colors === "string"
                ? JSON.parse(branding.brand_colors)
                : branding.brand_colors;
            colorData = Array.isArray(colorData) ? colorData : [];

            // Convert to color objects for UI
            colorObjects = colorData.map((item, index) => {
              // Handle both old format (string) and new format (object)
              const hex = typeof item === "string" ? item : item.hex;
              const role = typeof item === "object" ? item.role : "primary";
              const usage = typeof item === "object" ? item.usage : "";

              return {
                id: Date.now() + index, // Generate unique ID
                hex: hex,
                rgb: hexToRgb(hex),
                role: role,
                usage: usage || "",
              };
            });
          } catch (e) {
            console.error("Error parsing brand colors:", e);
          }
        }

        setBrandingData({
          colors: colorObjects,
          targetDemographics: branding.target_demographics || "",
          targetLocations: branding.target_locations || "",
          valueProposition: branding.value_proposition || "",
        });

        console.log("✅ Loaded branding data:", {
          colors: colorObjects,
          rawBrandColors: branding.brand_colors,
        });
      }

      setIsLoading(false);
    } catch (err) {
      console.error("Error fetching business data:", err);
      setError(err.message || "Failed to fetch business data");
      setIsLoading(false);
    }
  };

  // Helper function to convert hex to RGB
  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!result) return "0, 0, 0";
    return `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`;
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
    console.log(`🔄 Updating branding field "${field}":`, value);
    setBrandingData((prev) => {
      const updated = {
        ...prev,
        [field]: value,
      };
      console.log("📊 Updated brandingData:", updated);
      return updated;
    });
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

      // Convert color objects to array with hex, role, and usage for database
      const colorArray = brandingData.colors.map((color) => ({
        hex: color.hex,
        role: color.role || "primary",
        usage: color.usage || "",
      }));

      console.log("💾 Saving colors to database:", {
        brandingDataColors: brandingData.colors,
        colorArray,
        colorArrayJSON: JSON.stringify(colorArray),
      });

      // Update branding
      const { error: brandingError } = await supabase.from("branding").upsert(
        {
          business_id: businessData.id,
          brand_colors: JSON.stringify(colorArray),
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
        console.error("❌ Branding save error:", brandingError);
        throw brandingError;
      }

      console.log("✅ All data saved successfully to database");
      console.log("📊 Final saved color array:", colorArray);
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

