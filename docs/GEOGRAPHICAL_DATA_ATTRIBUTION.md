# Bangladesh Administrative Location Dataset Attribution

## 1. Primary Authoritative Source

- **Dataset Name:** Bangladesh - Subnational Administrative Boundaries (`cod-ab-bgd`, Version `v03`)
- **Original Publisher / Source:** Bangladesh Bureau of Statistics (BBS)
- **Distributor:** United Nations Office for the Coordination of Humanitarian Affairs (UN OCHA) — Field Information Services Section (FISS), published via the Humanitarian Data Exchange (HDX)
- **Source URL:** https://data.humdata.org/dataset/cod-ab-bgd
- **Inspected Resource:** `bgd_admin_boundaries.xlsx` (version `v03`; dataset dates `2023-05-21` to `2025-06-01`, last modified `2026-01-26`)
- **License:** Creative Commons Attribution for Intergovernmental Organisations ([CC BY-IGO](https://creativecommons.org/licenses/by/3.0/igo/))
- **Retrieval Date:** 2026-12-06
- **Coverage in Source (`bgd_admin_boundaries.xlsx`):**
  - `bgd_admin0`: 1 country (`BD` / Bangladesh)
  - `bgd_admin1`: 8 divisions (`adm1_pcode`: `BD10`–`BD60`)
  - `bgd_admin2`: 64 districts (`adm2_pcode`: e.g., `BD1004`–`BD6091`)
  - `bgd_admin3`: 507 level-3 features (495 Upazilas + 12 City Corporations)

## 2. Secondary Cross-Check & Bilingual Reference Source

- **Dataset Name:** Bangladesh Administrative Divisions (`bangladesh-administrative-divisions`)
- **Source URL:** https://github.com/open-admin-data/bangladesh-administrative-divisions
- **Inspected Files:** `data/all-division.json`, `data/all-district.json`, `data/all-upazila.json`, `data/schema.json`
- **License:** Creative Commons Attribution 4.0 International ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- **Retrieval Date:** 2026-12-06
- **Notice:** This secondary repository is an open-source community reference used strictly to cross-check the 8 / 64 / 495 hierarchy and supply Bengali (`name.local` -> `nameBn`) labels; no government endorsement is claimed for the secondary dataset.

## 3. Verification, Discrepancies, and Transformations Performed

1. **Cross-Check Summary:**
   - All **8 divisions** (`BD10`, `BD20`, `BD30`, `BD40`, `BD45`, `BD50`, `BD55`, `BD60`) and **64 districts** matched 1:1 by exact BBS/OCHA P-code, English name, and division linkage across both sources.
   - All **495 upazilas** matched 1:1 by exact `adm3_pcode` and parent `adm2_pcode` across both sources, with 0 missing upazilas.
   - **Bengali labels (`nameBn`):** Because `adm1_name1`–`adm3_name1` columns in COD-AB `bgd_admin_boundaries.xlsx` are empty, Bengali names were joined by exact P-code from `open-admin-data/bangladesh-administrative-divisions` (`0` missing labels across all 8 divisions, 64 districts, and 495 upazilas).
   - **Spelling harmonization:** For `BD55770090` (Panchagarh District), COD-AB uses `"Tentulia"` while the secondary GitHub JSON uses `"Tetulia"`. LeafLens retains the authoritative BBS/OCHA COD-AB English spelling `"Tentulia"` alongside Bengali `"তেঁতুলিয়া"`.

2. **Canonical Identifier Rules:**
   - Exact BBS/OCHA P-codes are preserved verbatim as string identifiers (`id` and `code`) including leading zeroes (e.g., `BD50100094`, `BD55270010`), paired with parent `divisionId` and `districtId` P-codes.
   - Legacy synthetic slug identifiers (`div-*`, `dist-*`, `upz-*`), incomplete explicit lists, and synthetic `"<District> Sadar"` fallback rows were removed completely.
   - Records are bundled statically in `frontend/src/constants/bangladeshLocationsData.ts` so the frontend has zero runtime network dependency on external third-party hosts.

3. **How City Corporations Were Handled:**
   - COD-AB `bgd_admin3` contains 507 polygons/rows: **495 Upazilas** and **12 City Corporations**:
     - `BD10065000` — Barishal City Corporation (Barishal)
     - `BD20151600` — Chattogram City Corporation (Chattogram)
     - `BD20195000` — Cumilla City Corporation (Cumilla)
     - `BD30262000` — Dhaka South City Corporation (Dhaka)
     - `BD30262500` — Dhaka North City Corporation (Dhaka)
     - `BD30333300` — Gazipur City Corporation (Gazipur)
     - `BD30674400` — Narayanganj City Corporation (Narayanganj)
     - `BD40473300` — Khulna City Corporation (Khulna)
     - `BD45614000` — Mymensingh City Corporation (Mymensingh)
     - `BD50816600` — Rajshahi City Corporation (Rajshahi)
     - `BD55857500` — Rangpur City Corporation (Rangpur)
     - `BD60915000` — Sylhet City Corporation (Sylhet)
   - These 12 City Corporations are **excluded** from `UPAZILAS` (and thus never appear in community post, edit, or consultant-queue upazila selectors) and are stored separately in `CITY_CORPORATIONS` for optional future urban/heatmap mapping needs.

4. **Verified Per-Division Counts:**
   | Division P-Code | Division | Districts | Upazilas (`UPAZILAS`) | Excluded City Corporations | COD-AB Admin-3 Total |
   | --- | --- | ---: | ---: | ---: | ---: |
   | `BD10` | Barishal | 6 | 42 | 1 | 43 |
   | `BD20` | Chattogram | 11 | 104 | 2 | 106 |
   | `BD30` | Dhaka | 13 | 89 | 4 | 93 |
   | `BD40` | Khulna | 10 | 59 | 1 | 60 |
   | `BD45` | Mymensingh | 4 | 35 | 1 | 36 |
   | `BD50` | Rajshahi | 8 | 67 | 1 | 68 |
   | `BD55` | Rangpur | 8 | 58 | 1 | 59 |
   | `BD60` | Sylhet | 4 | 41 | 1 | 42 |
   | **Total** | **8 Divisions** | **64** | **495** | **12** | **507** |
