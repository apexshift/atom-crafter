# WP REST API — `/wp-json/wp/v2/types` CPT Discovery

**Issue:** #613
**Sources:** WordPress core `src/wp-includes/rest-api/endpoints/class-wp-rest-post-types-controller.php`, `src/wp-includes/class-wp-post-type.php`, `src/wp-includes/post.php` (all from `wordpress-develop` trunk on GitHub)

---

## 1. Response Shape

`GET /wp-json/wp/v2/types` returns an object keyed by post-type slug (not an array). Each value is a type object. Example structure:

```json
{
  "post": { ... },
  "page": { ... },
  "my-cpt": { ... }
}
```

### Fields per type object

| Field | Type | Context | Description |
|---|---|---|---|
| `capabilities` | object | edit | Map of capability names for this type |
| `description` | string | view, edit | Human-readable description |
| `hierarchical` | boolean | view, edit | Whether type supports parent/child hierarchy |
| `viewable` | boolean | edit | Whether the type is publicly queryable |
| `labels` | object | edit | Full label set (singular, plural, menu name, etc.) |
| `name` | string | view, edit, embed | Plural display name (e.g. "Posts") |
| `slug` | string | view, edit, embed | Post type key (e.g. "post") |
| `supports` | object | edit | Feature flags: title, editor, thumbnail, etc. |
| `has_archive` | boolean/string | view, edit | Whether archive exists; may be archive slug string |
| `taxonomies` | array | view, edit | Slugs of associated taxonomies |
| `rest_base` | string | view, edit, embed | The URL segment used in REST endpoints |
| `rest_namespace` | string | view, edit, embed | Namespace (defaults to `wp/v2`) |
| `visibility` | object | edit | `show_in_nav_menus`, `show_ui` etc. |
| `icon` | string/null | view, edit | Dashicon slug or base64 SVG |
| `template` | array | view, edit | Default block template |
| `template_lock` | string/false | view, edit | Template lock mode |

**Source:** `class-wp-rest-post-types-controller.php` → `get_item_schema()`

Fields marked `edit` context only (`capabilities`, `supports`, `labels`, `viewable`, `visibility`) are **omitted from unauthenticated responses** even when the type itself is visible.

---

## 2. Built-in Types — Full List and REST Visibility

All 16 built-in types registered by `create_initial_post_types()` in `post.php`:

| Post Type Key | `show_in_rest` | `rest_base` | Exposed to `/wp/v2/types`? |
|---|---|---|---|
| `post` | `true` | `posts` | Yes |
| `page` | `true` | `pages` | Yes |
| `attachment` | `true` | `media` | Yes |
| `nav_menu_item` | `true` | `menu-items` | Yes |
| `wp_block` | `true` | `blocks` | Yes |
| `wp_template` | `true` | `templates` | Yes |
| `wp_template_part` | `true` | `template-parts` | Yes |
| `wp_global_styles` | `true` | `global-styles` | Yes |
| `wp_navigation` | `true` | `navigation` | Yes |
| `wp_font_family` | `true` | `font-families` | Yes |
| `wp_font_face` | `true` | `font-families/(?P<font_family_id>[\d]+)/font-faces` | Yes |
| `revision` | `false` | — | **No** |
| `custom_css` | `false` | — | **No** |
| `customize_changeset` | `false` | — | **No** |
| `oembed_cache` | `false` | — | **No** |
| `user_request` | `false` | — | **No** |

So the `/wp-json/wp/v2/types` endpoint only surfaces types that pass the `show_in_rest => true` filter. The 6 types with `show_in_rest: false` never appear at all.

**Source:** `post.php` → `create_initial_post_types()`

---

## 3. Authentication and `show_in_rest`

### `show_in_rest` as the primary gate

`get_items()` in the controller calls:

```php
get_post_types( array( 'show_in_rest' => true ), 'objects' )
```

Only types with `show_in_rest => true` are ever returned — to any caller, authenticated or not. This is the hard filter.

### What authentication changes

Without authentication (unauthenticated / `view` context):
- Types with `show_in_rest: true` are returned.
- `edit`-context-only fields (`capabilities`, `labels`, `supports`, `viewable`, `visibility`) are **stripped**.

With authentication (`edit` context, requires `edit_posts` capability):
- Same type list (still gated by `show_in_rest`).
- All fields including edit-context ones are returned.
- Types where the authenticated user lacks `edit_posts` capability are **skipped entirely** in edit context.

**Key finding:** Authentication does NOT unlock additional post types. `show_in_rest: false` types remain invisible regardless. Authentication only exposes additional *fields* on already-visible types, and in edit context can narrow the list further per-user capability.

**Source:** `class-wp-rest-post-types-controller.php` → `get_items()`, `get_items_permissions_check()`, `prepare_item_for_response()`

---

## 4. `rest_base` vs Post Type Slug — Edge Cases

`rest_base` defaults to the post type key when not explicitly set (`class-wp-post-type.php`: `rest_base` defaults to `false`, and the REST controller falls back to `$post_type->name` when `rest_base` is falsy).

**Cases where `rest_base` differs from the post type key:**

1. **All core built-in types diverge:**
   - `post` → `rest_base: posts`
   - `page` → `rest_base: pages`
   - `attachment` → `rest_base: media`
   - `nav_menu_item` → `rest_base: menu-items`
   - `wp_block` → `rest_base: blocks`
   - `wp_template` → `rest_base: templates`
   - `wp_template_part` → `rest_base: template-parts`
   - `wp_global_styles` → `rest_base: global-styles`
   - `wp_navigation` → `rest_base: navigation`
   - `wp_font_family` → `rest_base: font-families`
   - `wp_font_face` → `rest_base: font-families/(?P<font_family_id>[\\d]+)/font-faces` (nested route)

2. **Plugin/theme CPTs:** Any CPT registered with an explicit `rest_base` argument will differ. Common pattern: a CPT key is `my_plugin_event` (20 chars, contains underscore) but `rest_base` is set to `events` for a cleaner URL.

3. **`wp_font_face` is extreme:** its `rest_base` is a regex-containing nested route path, not a simple slug at all.

**Practical implication:** Always use `rest_base` (not the key/`slug` field) when constructing API endpoint URLs. The `slug` field is the post type key used in WP queries; `rest_base` is the URL segment.

**Source:** `class-wp-post-type.php`, `post.php`

---

## 5. Identifying "User-Meaningful" CPTs

### The filter strategy

After fetching `/wp-json/wp/v2/types`, apply these exclusions to arrive at content types worth presenting to a user:

**Always exclude — core infrastructure types exposed in REST:**

```
attachment        (media library — separate UI concern)
nav_menu_item     (navigation menus — structural, not content)
wp_block          (reusable blocks — editor internals)
wp_template       (block templates — theme layer)
wp_template_part  (template parts — theme layer)
wp_global_styles  (global styles — theme layer)
wp_navigation     (navigation entities — FSE only)
wp_font_family    (font management — site config)
wp_font_face      (font management — site config)
```

**Already excluded by WordPress itself (show_in_rest: false):**
`revision`, `custom_css`, `customize_changeset`, `oembed_cache`, `user_request`

### Positive signals for "user-meaningful" types

A type is likely user-meaningful if it meets **all** of:

1. `show_in_rest: true` (already guaranteed by being in the response)
2. `_builtin: false` OR the type key is `post` or `page` (the two builtin content types)
3. `visibility.show_ui: true` (edit context) — means it has a WP admin UI
4. `visibility.show_in_nav_menus: true` (edit context) — means it's treated as browsable content
5. `hierarchical` is available and the type has a meaningful `has_archive` or is expected to have permalink structure

### Recommended denylist approach (no auth needed)

Without edit-context auth, `visibility` is not available. Use a slug denylist:

```js
const INTERNAL_TYPES = new Set([
  'attachment',
  'nav_menu_item',
  'wp_block',
  'wp_template',
  'wp_template_part',
  'wp_global_styles',
  'wp_navigation',
  'wp_font_family',
  'wp_font_face',
]);

const userTypes = Object.values(typesResponse).filter(
  (t) => !INTERNAL_TYPES.has(t.slug)
);
```

This leaves `post`, `page`, and any third-party CPTs.

### With edit-context auth

```js
const userTypes = Object.values(typesResponse).filter((t) => {
  if (INTERNAL_TYPES.has(t.slug)) return false;
  if (t.visibility && !t.visibility.show_ui) return false;
  return true;
});
```

### Naming for display

Use `t.name` (plural label, e.g. "Posts", "Events") for the UI label. Use `t.rest_base` — never `t.slug` — to construct fetch URLs like `/wp-json/wp/v2/${t.rest_base}`.

---

## Summary Table

| Question | Answer |
|---|---|
| Response shape | Object keyed by slug; ~16 fields per type; edit-only fields hidden without auth |
| Internal REST-exposed types to filter | 9 core types (see denylist above) |
| REST-hidden types | 5 types with `show_in_rest: false` — never appear |
| Auth unlocks more types? | No — only unlocks more fields |
| `rest_base` ≠ slug? | Yes — all 11 core REST types differ; any CPT can set its own |
| User-meaningful subset | Exclude the 9 internal types; show `post`, `page`, + third-party CPTs |
