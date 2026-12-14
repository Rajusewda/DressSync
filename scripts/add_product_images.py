#!/usr/bin/env python3
"""
Assign sample fashion photos to products already uploaded to DressSync.

Run from the DressSync project root:
    python scripts/add_product_images.py

Uses the existing authenticated seller API. It updates only products owned
by the seller whose token is supplied. It does not create duplicate products.
"""

import getpass
import json
import time
import urllib.error
import urllib.parse
import urllib.request

API_ROOT = "http://127.0.0.1:8000/api/seller/products"

# Public Unsplash image CDN URLs used as sample catalogue imagery.
# These are illustrative test photos, not guaranteed photos of the exact item.
IMAGE_SETS = {
    "women": [
        "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=900&auto=format&fit=crop",
    ],
    "men": [
        "https://images.unsplash.com/photo-1516257984-b1b4d707412e?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1618354691373-d851c5c3a990?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1617137968427-85924c800a22?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&auto=format&fit=crop",
    ],
    "kids": [
        "https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1503919005314-30d93d07d823?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1519689680058-324335c77eba?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1471286174890-9c112ffca5b4?w=900&auto=format&fit=crop",
    ],
    "unisex": [
        "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1551488831-00ddcb6c6bd3?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=900&auto=format&fit=crop",
        "https://images.unsplash.com/photo-1523398002811-999ca8dec234?w=900&auto=format&fit=crop",
    ],
}

CATEGORY_IMAGES = {
    "dress": ["https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=900&auto=format&fit=crop",
              "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=900&auto=format&fit=crop"],
    "shirt": ["https://images.unsplash.com/photo-1598033129183-c4f50c736f10?w=900&auto=format&fit=crop",
              "https://images.unsplash.com/photo-1603252109303-2751441dd157?w=900&auto=format&fit=crop"],
    "t shirt": ["https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&auto=format&fit=crop"],
    "jeans": ["https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&auto=format&fit=crop"],
    "hoodie": ["https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=900&auto=format&fit=crop"],
    "backpack": ["https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=900&auto=format&fit=crop"],
    "cap": ["https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=900&auto=format&fit=crop"],
}


def request_json(url, token, method="GET", payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            **({"Content-Type": "application/json"} if data is not None else {}),
        },
    )
    with urllib.request.urlopen(req, timeout=40) as response:
        return json.loads(response.read().decode("utf-8"))


def pick_image(product, index):
    audience = product.get("audience") or "unisex"
    category_text = " ".join(
        str(product.get(k) or "") for k in ("category", "subcategory", "name")
    ).lower()

    for key, urls in CATEGORY_IMAGES.items():
        if key in category_text:
            return urls[index % len(urls)]

    urls = IMAGE_SETS.get(audience, IMAGE_SETS["unisex"])
    return urls[index % len(urls)]


def main():
    token = getpass.getpass("Seller access token (hidden): ").strip()
    if not token:
        raise SystemExit("No token entered; nothing changed.")

    # Fetch all products belonging to this seller.
    response = request_json(f"{API_ROOT}?page=1&page_size=100", token)
    data = response.get("data", response)
    products = list(data.get("items", []))
    total_pages = int(data.get("total_pages", 1))

    for page in range(2, total_pages + 1):
        response = request_json(f"{API_ROOT}?page={page}&page_size=100", token)
        data = response.get("data", response)
        products.extend(data.get("items", []))

    if not products:
        raise SystemExit("No seller products found. Nothing changed.")

    missing_images = [p for p in products if not p.get("image_url")]
    print(f"\nFound {len(products)} products owned by this seller.")
    print(f"Products missing images: {len(missing_images)}.")
    print("Only missing image_url fields will be filled; existing images will be preserved.")
    if not missing_images:
        raise SystemExit("All products already have images. Nothing changed.")

    if input("Type ADD-IMAGES to continue: ").strip() != "ADD-IMAGES":
        raise SystemExit("Cancelled. No products were changed.")

    updated = 0
    failed = []
    for index, product in enumerate(missing_images):
        product_id = product["product_id"]
        image_url = pick_image(product, index)

        # Send the complete ProductWrite payload because this endpoint uses PUT.
        payload = {
            "name": product["name"],
            "description": product["description"],
            "category": product["category"],
            "subcategory": product.get("subcategory"),
            "brand": product.get("brand"),
            "price": product["price"],
            "image_url": image_url,
            "colors": product.get("colors") or [],
            "available_sizes": product.get("available_sizes") or [],
            "material": product.get("material"),
            "occasions": product.get("occasions") or [],
            "audience": product.get("audience"),
            "stock_quantity": product.get("stock_quantity"),
            "is_active": product.get("is_active", True),
        }

        url = f"{API_ROOT}/{urllib.parse.quote(product_id, safe='')}"
        try:
            request_json(url, token, method="PUT", payload=payload)
            updated += 1
            print(f"[{index + 1:03d}/{len(missing_images)}] Image assigned: {product.get('name')} ({product_id})")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            failed.append({"product_id": product_id, "name": product.get("name"),
                           "status": exc.code, "error": detail})
            print(f"[{index + 1:03d}/{len(missing_images)}] FAILED {product_id}: HTTP {exc.code} {detail}")
            if exc.code in (401, 403):
                print("Authentication/permission error; stopping.")
                break
        except Exception as exc:
            failed.append({"product_id": product_id, "name": product.get("name"),
                           "error": str(exc)})
            print(f"[{index + 1:03d}/{len(missing_images)}] FAILED {product_id}: {exc}")
        time.sleep(0.12)

    print("\n========== IMAGE UPDATE SUMMARY ==========")
    print(f"Updated: {updated}/{len(missing_images)}")
    print(f"Failed:  {len(failed)}")
    if failed:
        with open("product_image_update_failures.json", "w", encoding="utf-8") as file:
            json.dump(failed, file, indent=2)
        print("Failure details: product_image_update_failures.json")


if __name__ == "__main__":
    main()
