"""Product listing, search, filters, pagination, cart and wishlist."""
import pytest

from conftest import auth, make_product, make_user


def items(response):
    return [i["product_id"] for i in response.json()["data"]["items"]]


def test_listing_hides_inactive_products_and_detail_404s(client, session):
    make_product(session, "P1")
    make_product(session, "HIDDEN", is_active=False)
    assert items(client.get("/api/v1/products/")) == ["P1"]
    assert client.get("/api/v1/products/HIDDEN").status_code == 404
    assert client.get("/api/v1/products/DOES-NOT-EXIST").status_code == 404
    assert client.get("/api/v1/products/P1").json()["data"]["product_id"] == "P1"


def test_filters_audience_category_brand_price_and_stock(client, session):
    make_product(session, "M1", audience="men", category="Shirts", brand="Acme", price=500, stock_quantity=5)
    make_product(session, "W1", audience="women", category="Dresses", brand="Zed", price=2500, stock_quantity=0)
    make_product(session, "U1", audience="unisex", category="Shirts", brand="Acme", price=900)
    assert set(items(client.get("/api/v1/products/", params={"audience": "men"}))) == {"M1", "U1"}   # unisex included
    assert set(items(client.get("/api/v1/products/", params={"audience": "women"}))) == {"W1", "U1"}
    assert set(items(client.get("/api/v1/products/", params={"category": "shirts"}))) == {"M1", "U1"}   # case-insensitive
    assert items(client.get("/api/v1/products/", params={"brand": "zed"})) == ["W1"]
    assert items(client.get("/api/v1/products/", params={"min_price": 1000})) == ["W1"]
    assert set(items(client.get("/api/v1/products/", params={"max_price": 900}))) == {"M1", "U1"}
    assert set(items(client.get("/api/v1/products/", params={"in_stock": "true"}))) == {"M1", "U1"}    # W1 stock 0


def test_text_search_matches_all_words_and_treats_wildcards_literally(client, session):
    make_product(session, "A", name="Blue Cotton Shirt")
    make_product(session, "B", name="Red Cotton Dress", category="Dresses", subcategory="Dresses", description="Festive wear")
    assert items(client.get("/api/v1/products/", params={"search": "blue shirt"})) == ["A"]
    assert set(items(client.get("/api/v1/products/", params={"search": "cotton"}))) == {"A", "B"}
    assert client.get("/api/v1/products/", params={"search": "%"}).json()["data"]["total"] == 0
    assert client.get("/api/v1/products/", params={"search": "_"}).json()["data"]["total"] == 0
    assert client.get("/api/v1/products/", params={"search": "' OR 1=1 --"}).json()["data"]["total"] == 0


def test_sorting_and_pagination(client, session):
    for i, price in enumerate([300, 100, 200], start=1):
        make_product(session, f"P{i}", price=price, name=f"Item {i}")
    assert items(client.get("/api/v1/products/", params={"sort": "price_asc"})) == ["P2", "P3", "P1"]
    assert items(client.get("/api/v1/products/", params={"sort": "price_desc"})) == ["P1", "P3", "P2"]
    assert items(client.get("/api/v1/products/", params={"sort": "newest"})) == ["P3", "P2", "P1"]
    page = client.get("/api/v1/products/", params={"page_size": 2, "page": 2}).json()["data"]
    assert page["total"] == 3 and page["total_pages"] == 2 and len(page["items"]) == 1


@pytest.mark.parametrize("params", [
    {"page": 0}, {"page_size": 0}, {"page_size": 101}, {"sort": "random"}, {"audience": "aliens"},
    {"min_price": 10, "max_price": 5}, {"min_price": -1}, {"search": "x" * 201},
])
def test_invalid_listing_parameters_are_rejected(client, params):
    assert client.get("/api/v1/products/", params=params).status_code == 422


def test_facets_and_by_ids(client, session):
    make_product(session, "A", category="Shirts", brand="Acme", price=100)
    make_product(session, "B", category="Dresses", brand="Acme", price=900)
    make_product(session, "C", is_active=False, category="Hidden", price=5)
    facets = client.get("/api/v1/products/facets").json()["data"]
    assert {c["name"] for c in facets["categories"]} == {"Shirts", "Dresses"}
    assert facets["price_range"] == {"min": 100.0, "max": 900.0}
    got = client.post("/api/v1/products/by-ids", json={"ids": ["A", "C", "NOPE", "A"]}).json()["data"]
    assert [p["product_id"] for p in got["items"]] == ["A"] and set(got["missing"]) == {"C", "NOPE"}
    assert client.post("/api/v1/products/by-ids", json={"ids": []}).status_code == 422
    assert client.post("/api/v1/products/by-ids", json={"ids": [str(i) for i in range(61)]}).status_code == 422


# ------------------------------------------------------------------------------------------ cart
def test_cart_crud_merge_duplicates_and_quantity_limits(client, session):
    user = make_user(session)
    make_product(session, "P1")
    h = auth(user)
    r = client.put("/api/cart", headers=h, json={"items": [
        {"product_id": "P1", "quantity": 15, "selected_size": "M"},
        {"product_id": "P1", "quantity": 15, "selected_size": "M"},      # duplicate variant -> merged, capped
        {"product_id": "P1", "quantity": 1, "selected_size": "L"},       # other variant stays separate
        {"product_id": "GHOST", "quantity": 1},                           # unknown product ignored
    ]})
    rows = r.json()["data"]["items"]
    assert {(i["selectedSize"], i["quantity"]) for i in rows} == {("M", 20), ("L", 1)}
    # update quantity
    client.put("/api/cart", headers=h, json={"items": [{"product_id": "P1", "quantity": 3, "selected_size": "M"}]})
    assert client.get("/api/cart", headers=h).json()["data"]["items"][0]["quantity"] == 3
    # remove everything
    client.put("/api/cart", headers=h, json={"items": []})
    assert client.get("/api/cart", headers=h).json()["data"]["items"] == []


@pytest.mark.parametrize("line", [
    {"product_id": "P1", "quantity": 0}, {"product_id": "P1", "quantity": 21}, {"product_id": "", "quantity": 1},
    {"product_id": "P1", "quantity": -5}, {"quantity": 1},
])
def test_invalid_cart_lines_are_rejected(client, session, line):
    user = make_user(session)
    make_product(session, "P1")
    assert client.put("/api/cart", headers=auth(user), json={"items": [line]}).status_code == 422


def test_cart_merge_adds_to_existing_server_cart(client, session):
    user = make_user(session)
    make_product(session, "P1")
    h = auth(user)
    client.put("/api/cart", headers=h, json={"items": [{"product_id": "P1", "quantity": 2}]})
    merged = client.post("/api/cart/merge", headers=h, json={"items": [{"product_id": "P1", "quantity": 3}]})
    assert merged.json()["data"]["items"][0]["quantity"] == 5


def test_cart_never_shows_inactive_products_and_clamps_to_stock(client, session):
    user = make_user(session)
    make_product(session, "LOW", stock_quantity=2)
    make_product(session, "GONE")
    h = auth(user)
    client.put("/api/cart", headers=h, json={"items": [{"product_id": "LOW", "quantity": 9}, {"product_id": "GONE", "quantity": 1}]})
    from app.models.product import Product
    session.query(Product).filter_by(product_id="GONE").update({"is_active": False})
    session.commit()
    rows = client.get("/api/cart", headers=h).json()["data"]["items"]
    assert [(r["product_id"], r["quantity"]) for r in rows] == [("LOW", 2)]


def test_wishlist_dedupes_ignores_unknown_and_replaces(client, session):
    user = make_user(session)
    make_product(session, "P1")
    make_product(session, "P2")
    h = auth(user)
    r = client.put("/api/wishlist", headers=h, json={"product_ids": ["P1", "P1", "GHOST", "P2"]})
    assert [i["product_id"] for i in r.json()["data"]["items"]] == ["P1", "P2"]
    merged = client.post("/api/wishlist/merge", headers=h, json={"product_ids": ["P2", "P1"]})
    assert len(merged.json()["data"]["items"]) == 2
    r = client.put("/api/wishlist", headers=h, json={"product_ids": ["P2"]})            # remove P1
    assert [i["product_id"] for i in r.json()["data"]["items"]] == ["P2"]
    assert client.put("/api/wishlist", headers=h, json={"product_ids": ["x"] * 201}).status_code == 422
