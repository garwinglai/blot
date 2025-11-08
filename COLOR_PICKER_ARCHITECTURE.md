# Color Picker Architecture

## Overview
Clean, modular architecture for adding and editing brand colors with a visual color picker.

## Components

### 1. `ColorPickerModal.jsx`
**Location:** `src/components/branding/ColorPickerModal.jsx`

**Purpose:** Modal component for adding/editing brand colors

**Features:**
- Visual color wheel using `react-colorful`
- Hex code input with validation
- Live color preview
- Role selector with default usage suggestions
- Usage input field (auto-fills based on role, editable)
- Handles both add and edit modes

**Props:**
```javascript
{
  isOpen: boolean,           // Controls modal visibility
  onClose: () => void,       // Close handler
  onSave: (colorData) => void, // Save handler
  initialColor: string,      // Default color for new colors
  existingColor: object      // Existing color data for editing
}
```

**Color Data Structure:**
```javascript
{
  id: number,        // Unique identifier (timestamp for new colors)
  hex: string,       // Hex code (e.g., "#3B82F6")
  rgb: string,       // RGB values (e.g., "59, 130, 246")
  role: string,      // Color role (e.g., "primary", "secondary")
  usage: string      // How color is used (e.g., "Buttons, CTAs, Links")
}
```

## Hooks

### 2. `useBranding.js`
**Location:** `src/hooks/useBranding.js`

**Purpose:** Handles styling-related UI logic (brand colors modal state only)

**Parameters:**
- `brandColors` - Array of color objects from parent
- `updateBrandingInfo` - Function to update branding data in parent

**IMPORTANT:** This hook does NOT create its own `useBusinessData` instance. It receives data and functions from the parent to avoid duplicate state issues.

**Responsibilities:**
- Manages color picker modal state
- Handles add/edit/delete color operations via parent's update function

**State:**
- `isModalOpen` - Modal visibility
- `editingColor` - Color being edited (null for new colors)

**Methods:**
- `handleAddColor()` - Opens modal for new color
- `handleEditColor(color)` - Opens modal for editing
- `handleSaveColor(colorData)` - Saves new or edited color
- `handleDeleteColor(color)` - Removes color
- `handleCloseModal()` - Closes modal and resets state

### 3. `useBusinessData.js`
**Location:** `src/hooks/useBusinessData.js`

**Purpose:** Handles ALL business logic and database operations

**Data Flow:**
1. Colors stored in `brandingData.colors` array (color objects with id, hex, rgb)
2. `updateBrandingInfo("colors", updatedArray)` updates local state
3. `saveAllData()` converts color objects to hex array and persists to database in `branding.brand_colors` (JSON)

**Database Conversion:**
- **Saving**: Color objects → Extract hex, role, and usage → JSON array → Database
- **Loading**: Database → JSON array → Convert to color objects (add id, rgb) → Local state

**Backward Compatibility:** The loading logic handles multiple formats:
- Old format: String array `["#3B82F6"]`
- Mid format: Object array without usage `[{ "hex": "#3B82F6", "role": "primary" }]`
- New format: Object array with usage `[{ "hex": "#3B82F6", "role": "primary", "usage": "Buttons" }]`

## Data Flow

### Adding a Color:
```
User clicks "Add color"
  ↓
useBranding.handleAddColor() - Opens modal
  ↓
User selects color from picker
  ↓
ColorPickerModal.handleSave() - Creates color object
  ↓
useBranding.handleSaveColor() - Adds to colors array
  ↓
useBusinessData.updateBrandingInfo() - Updates local state
  ↓
User clicks "Save changes"
  ↓
useBusinessData.saveAllData() - Saves to database
```

### Editing a Color:
```
User clicks edit on color card
  ↓
useBranding.handleEditColor(color) - Opens modal with existing data
  ↓
User modifies color
  ↓
ColorPickerModal.handleSave() - Updates color object
  ↓
useBranding.handleSaveColor() - Replaces in colors array
  ↓
useBusinessData.updateBrandingInfo() - Updates local state
  ↓
User clicks "Save changes"
  ↓
useBusinessData.saveAllData() - Saves to database
```

## Database Schema

**Table:** `branding`

**Column:** `brand_colors` (TEXT/JSON)

**Format:** JSON string containing array of color objects with hex, role, and usage
```json
[
  { 
    "hex": "#3B82F6", 
    "role": "primary", 
    "usage": "Buttons, CTAs, Links" 
  },
  { 
    "hex": "#8B5CF6", 
    "role": "secondary", 
    "usage": "Supporting elements, Secondary actions" 
  },
  { 
    "hex": "#10B981", 
    "role": "accent", 
    "usage": "Highlights, Emphasis" 
  },
  { 
    "hex": "#6B7280", 
    "role": "neutral", 
    "usage": "Backgrounds, Borders, Text" 
  }
]
```

**Color Roles & Default Usage:**
- `primary` (default) → "Buttons, CTAs, Links"
- `secondary` → "Supporting elements, Secondary actions"
- `accent` → "Highlights, Emphasis"
- `neutral` → "Backgrounds, Borders, Text"

**Local State Format (UI):**
```javascript
[
  {
    id: 1699123456789,
    hex: "#3B82F6",
    rgb: "59, 130, 246",
    role: "primary",
    usage: "Buttons, CTAs, Links"
  },
  {
    id: 1699123456790,
    hex: "#8B5CF6",
    rgb: "139, 92, 246",
    role: "secondary",
    usage: "Supporting elements, Secondary actions"
  }
]
```

## Key Design Decisions

### 1. Separation of Concerns
- **ColorPickerModal**: Pure UI component, no business logic
- **useBranding**: Modal state management only, receives data from parent
- **useBusinessData**: All business logic and database operations

**Critical:** `useBranding` does NOT create its own `useBusinessData` instance. It receives `brandColors` and `updateBrandingInfo` from the parent component to avoid duplicate state.

### 2. Local State Management
- Colors are stored in local state until user clicks "Save changes"
- Allows multiple edits before persisting to database
- Better UX - user can experiment without commitment

### 3. Modal State in useBranding
- Modal state lives in `useBranding` hook, not component
- Makes it reusable - can be triggered from anywhere
- Keeps component clean and focused

### 4. Semantic Color Roles & Usage
- Each color has a role (primary, secondary, accent, neutral)
- Each role has a default usage description
- Usage field auto-fills based on role but is fully editable
- Helps marketing AI understand **both** what the color is AND how to use it
- Provides rich context for automated design and copy decisions

### 5. Minimal Database Storage
- Only hex, role, and usage stored in database (not full objects)
- RGB values calculated on-the-fly when loading
- IDs generated fresh each time (not persisted)
- Reduces storage size while maintaining semantic meaning and context

### 6. Timestamp-based IDs
- Uses `Date.now()` for new color IDs
- Simple, collision-resistant for single-user operations
- No need for UUID library
- IDs are ephemeral (regenerated on fetch)

## Dependencies

- `react-colorful` - Color picker component
- `@heroicons/react` - Icons (XMarkIcon)

## Future Enhancements

1. **Color Validation**
   - Prevent duplicate colors
   - Warn about similar colors

2. **Color Naming (Optional)**
   - Allow users to optionally add names/labels
   - Auto-generate names based on color

3. **Color Suggestions**
   - AI-powered color palette generation
   - Accessibility contrast checking

4. **Bulk Operations**
   - Import color palette from image
   - Export colors to CSS/design tools

5. **Color History**
   - Track color changes
   - Undo/redo functionality

