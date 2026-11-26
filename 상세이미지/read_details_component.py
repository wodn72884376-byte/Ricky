with open("../src/components/store/product-details.tsx", "r", encoding="utf-8") as f:
    details_component = f.read()

with open("pdp_details_code.txt", "w", encoding="utf-8") as out:
    out.write("=== PRODUCT-DETAILS.TSX ===\n")
    out.write(details_component + "\n")

print("Saved pdp_details_code.txt")
