"use client";

import { PRODUCT_TYPE_OPTIONS } from "@/constants/productTypes";
import { valueFieldFor, closeRateFieldFor } from "@/constants/productValueField";
import { Field, TextField, MoneyInput, PercentInput, SelectField, TextAreaField } from "./fields";

/** The right-hand column of the product modal: everything that isn't the photo. */
export default function ProductDetailFields({ fields, set, autoFocus }) {
  // The value input follows the type: lifetime value, value per customer, or AOV (productValueField).
  const value = valueFieldFor(fields.productType);
  const isCustomerValue = value.key === "customer_value_cents";
  const closeRate = closeRateFieldFor(fields.productType);
  return (
    <div className="space-y-3">
      <Field label="Product name" required>
        <TextField
          value={fields.title}
          onChange={set.setTitle}
          placeholder="e.g. Stainless water bottle"
          autoFocus={autoFocus}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Price" required>
          <MoneyInput value={fields.price} onChange={set.setPrice} placeholder="0.00" />
        </Field>
        <Field label={value.label} hint={value.hint}>
          <MoneyInput
            value={isCustomerValue ? fields.customerValue : fields.aov}
            onChange={isCustomerValue ? set.setCustomerValue : set.setAov}
            placeholder="0.00"
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Margin" hint="% profit per sale">
          <PercentInput value={fields.margin} onChange={set.setMargin} placeholder="0" />
        </Field>
        <Field label="Type">
          <SelectField value={fields.productType} onChange={set.setProductType} options={PRODUCT_TYPE_OPTIONS} />
        </Field>
      </div>

      {closeRate && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={closeRate.label} hint={closeRate.hint}>
            <PercentInput value={fields.closeRate} onChange={set.setCloseRate} placeholder="0" />
          </Field>
        </div>
      )}

      <Field label="Product URL" hint="Where Meta sends traffic">
        <TextField
          value={fields.url}
          onChange={set.setUrl}
          type="url"
          placeholder="https://yourstore.com/products/..."
        />
      </Field>

      <Field label="Description" hint="What it is, in plain words. Blot writes ad copy from this — be specific.">
        <TextAreaField
          value={fields.description}
          onChange={set.setDescription}
          rows={3}
          placeholder="e.g. A 3D-printed ceramic jar that holds your pet's whiskers as a keepsake."
        />
      </Field>
    </div>
  );
}
