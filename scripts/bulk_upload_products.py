#!/usr/bin/env python3
"""Upload 200 DressSync test products through the existing seller API.
Run from the project root: python scripts/bulk_upload_products.py
"""
import getpass, json, time, urllib.error, urllib.request

API = "http://127.0.0.1:8000/api/seller/products"
# Each audience has 10 product types; 5 variants of each = 50 products.
CATALOGUE = {
 "women": [
  ("Dresses","Midi Dresses","floral midi dress","Rayon",["S","M","L","XL"],["Casual","Brunch","Party"]),
  ("Tops","Casual Tops","casual summer top","Cotton",["S","M","L","XL"],["Casual","Daily Wear","Summer"]),
  ("Kurtas","Straight Kurtas","straight kurta","Cotton",["S","M","L","XL","XXL"],["Casual","Office","Festive"]),
  ("Jeans","Slim Fit Jeans","slim fit jeans","Denim",["26","28","30","32","34"],["Casual","Daily Wear"]),
  ("Shirts","Casual Shirts","women's casual shirt","Cotton",["S","M","L","XL"],["Casual","Office"]),
  ("Trousers","Wide Leg Trousers","wide leg trousers","Polyester",["S","M","L","XL"],["Casual","Office"]),
  ("Skirts","A Line Skirts","A-line skirt","Rayon",["S","M","L","XL"],["Casual","Party"]),
  ("Co-ord Sets","Casual Co-ord Sets","matching co-ord set","Cotton",["S","M","L","XL"],["Casual","Travel"]),
  ("Sweatshirts","Printed Sweatshirts","printed sweatshirt","Fleece",["S","M","L","XL"],["Casual","Winter"]),
  ("Jackets","Casual Jackets","lightweight casual jacket","Polyester",["S","M","L","XL"],["Casual","Travel","Winter"]),
 ],
 "men": [
  ("Shirts","Casual Shirts","men's casual shirt","Cotton",["S","M","L","XL","XXL"],["Casual","Daily Wear","Office"]),
  ("T Shirts","Printed T Shirts","printed T-shirt","Cotton",["S","M","L","XL","XXL"],["Casual","Daily Wear"]),
  ("Jeans","Slim Fit Jeans","slim fit jeans","Denim",["28","30","32","34","36"],["Casual","Daily Wear"]),
  ("Trousers","Formal Trousers","formal trousers","Polyester",["28","30","32","34","36"],["Office","Formal"]),
  ("Kurtas","Cotton Kurtas","cotton kurta","Cotton",["S","M","L","XL","XXL"],["Festive","Traditional"]),
  ("Hoodies","Pullover Hoodies","pullover hoodie","Fleece",["S","M","L","XL","XXL"],["Casual","Winter"]),
  ("Jackets","Casual Jackets","casual jacket","Polyester",["S","M","L","XL","XXL"],["Casual","Travel","Winter"]),
  ("Shorts","Casual Shorts","casual shorts","Cotton",["S","M","L","XL"],["Casual","Sports"]),
  ("Blazers","Casual Blazers","casual blazer","Polyester",["S","M","L","XL"],["Party","Office","Formal"]),
  ("Sweatshirts","Crew Neck Sweatshirts","crew neck sweatshirt","Fleece",["S","M","L","XL","XXL"],["Casual","Winter"]),
 ],
 "kids": [
  ("T Shirts","Printed T Shirts","kids printed T-shirt","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Daily Wear"]),
  ("Dresses","Casual Dresses","kids casual dress","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Party"]),
  ("Shirts","Casual Shirts","kids casual shirt","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Party"]),
  ("Jeans","Denim Jeans","kids denim jeans","Denim",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Daily Wear"]),
  ("Shorts","Cotton Shorts","kids cotton shorts","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Summer"]),
  ("Hoodies","Printed Hoodies","kids printed hoodie","Fleece",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Winter"]),
  ("Kurtas","Festive Kurtas","kids festive kurta","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Festive","Traditional"]),
  ("Trousers","Casual Trousers","kids casual trousers","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Daily Wear"]),
  ("Sweatshirts","Winter Sweatshirts","kids winter sweatshirt","Fleece",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Winter"]),
  ("Co-ord Sets","Playwear Co-ord Sets","kids playwear co-ord set","Cotton",["2-3Y","3-4Y","4-5Y","5-6Y","7-8Y"],["Casual","Playwear"]),
 ],
 "unisex": [
  ("Hoodies","Oversized Hoodies","oversized hoodie","Fleece",["S","M","L","XL","XXL"],["Casual","Winter","Travel"]),
  ("T Shirts","Basic T Shirts","basic crew neck T-shirt","Cotton",["S","M","L","XL","XXL"],["Casual","Daily Wear"]),
  ("Sweatshirts","Crew Neck Sweatshirts","crew neck sweatshirt","Fleece",["S","M","L","XL","XXL"],["Casual","Winter"]),
  ("Joggers","Cotton Joggers","cotton joggers","Cotton",["S","M","L","XL","XXL"],["Casual","Sports"]),
  ("Track Pants","Sports Track Pants","sports track pants","Polyester",["S","M","L","XL","XXL"],["Sports","Workout"]),
  ("Caps","Everyday Caps","everyday baseball cap","Cotton",["One Size"],["Casual","Outdoor"]),
  ("Backpacks","Casual Backpacks","casual everyday backpack","Polyester",["One Size"],["Travel","College","Daily Use"]),
  ("Socks","Ankle Socks","comfortable ankle socks","Cotton",["Free Size"],["Daily Wear","Sports"]),
  ("Jackets","Lightweight Jackets","lightweight zip jacket","Polyester",["S","M","L","XL","XXL"],["Casual","Travel"]),
  ("Shorts","Athletic Shorts","athletic shorts","Polyester",["S","M","L","XL","XXL"],["Sports","Workout"]),
 ]
}
COLORS = [["Black","White","Grey"],["Navy","Blue","White"],["Olive","Beige","Black"],["Pink","Lavender","White"],["Maroon","Cream","Brown"]]
PRICES = [499,599,699,799,899,999,1199,1299,1499,1699]

def products():
    for audience, groups in CATALOGUE.items():
        for gi, (category, subcategory, style, material, sizes, occasions) in enumerate(groups):
            for variant in range(1, 6):
                yield {
                    "name": f"{style.title()} - Style {variant:02d}",
                    "description": f"{style.capitalize()} designed for {audience} fashion. Made from comfortable {material.lower()} fabric with a versatile fit. Suitable for {', '.join(occasions).lower()}.",
                    "category": category, "subcategory": subcategory, "brand": "DressSync",
                    "price": PRICES[(gi * 2 + variant - 1) % len(PRICES)], "image_url": None,
                    "colors": COLORS[(gi + variant - 1) % len(COLORS)], "available_sizes": sizes,
                    "material": material, "occasions": occasions, "audience": audience,
                    "stock_quantity": 20 + variant * 5, "is_active": True,
                }

def main():
    token = getpass.getpass("Seller access token (input hidden): ").strip()
    if not token:
        raise SystemExit("No token supplied; nothing uploaded.")
    items = list(products())
    print(f"Prepared {len(items)} products: 50 each for men, women, kids and unisex.")
    if input('Type UPLOAD to proceed: ').strip() != "UPLOAD":
        raise SystemExit("Cancelled; nothing uploaded.")
    counts = {a: 0 for a in CATALOGUE}
    failures = []
    for n, item in enumerate(items, 1):
        req = urllib.request.Request(API, data=json.dumps(item).encode(), method="POST", headers={
            "Authorization": f"Bearer {token}", "Content-Type": "application/json", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                result = json.loads(response.read().decode())
                if response.status in (200, 201) and result.get("success", True):
                    counts[item["audience"]] += 1
                    print(f"[{n:03}/200] OK {result.get('data', {}).get('product_id', '')} — {item['name']}")
                else:
                    failures.append({"number": n, "name": item["name"], "error": str(result)})
                    print(f"[{n:03}/200] FAILED — {item['name']}")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")
            failures.append({"number": n, "name": item["name"], "error": f"HTTP {exc.code}: {detail}"})
            print(f"[{n:03}/200] FAILED HTTP {exc.code}: {detail}")
            if exc.code in (401, 403):
                print("Stopping: token invalid or seller not permitted to create products.")
                break
        except Exception as exc:
            failures.append({"number": n, "name": item["name"], "error": str(exc)})
            print(f"[{n:03}/200] FAILED — {exc}")
        time.sleep(0.15)
    print("\nUPLOAD SUMMARY")
    for audience in ("men", "women", "kids", "unisex"):
        print(f"{audience}: {counts[audience]}/50")
    print(f"Total created: {sum(counts.values())}/200; failed: {len(failures)}")
    if failures:
        with open("bulk_upload_failures.json", "w") as f:
            json.dump(failures, f, indent=2)
        print("Failure details: bulk_upload_failures.json")

if __name__ == "__main__":
    main()
