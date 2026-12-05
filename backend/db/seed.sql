-- LeafLens Reference Seed Data (Idempotent)
-- Seeds Bangladesh Divisions, 64 Districts, representative Upazilas, Crops, and Diseases.

BEGIN;

-- 1. Divisions (All 8 Divisions of Bangladesh)
INSERT INTO "divisions" ("name", "code") VALUES
    ('Barishal', '10'),
    ('Chattogram', '20'),
    ('Dhaka', '30'),
    ('Khulna', '40'),
    ('Mymensingh', '45'),
    ('Rajshahi', '50'),
    ('Rangpur', '55'),
    ('Sylhet', '60')
ON CONFLICT ("name") DO NOTHING;

-- 2. Districts (All 64 Districts of Bangladesh)
WITH div AS (
    SELECT "id", "name" FROM "divisions"
)
INSERT INTO "districts" ("division_id", "name", "code")
SELECT div."id", d."name", d."code"
FROM (VALUES
    -- Barishal (6)
    ('Barishal', 'Barguna', '1004'),
    ('Barishal', 'Barishal', '1006'),
    ('Barishal', 'Bhola', '1009'),
    ('Barishal', 'Jhalokati', '1042'),
    ('Barishal', 'Patuakhali', '1078'),
    ('Barishal', 'Pirojpur', '1079'),
    -- Chattogram (11)
    ('Chattogram', 'Bandarban', '2003'),
    ('Chattogram', 'Brahmanbaria', '2012'),
    ('Chattogram', 'Chandpur', '2013'),
    ('Chattogram', 'Chattogram', '2015'),
    ('Chattogram', 'Comilla', '2019'),
    ('Chattogram', 'Cox''s Bazar', '2022'),
    ('Chattogram', 'Feni', '2030'),
    ('Chattogram', 'Khagrachhari', '2046'),
    ('Chattogram', 'Lakshmipur', '2051'),
    ('Chattogram', 'Noakhali', '2075'),
    ('Chattogram', 'Rangamati', '2084'),
    -- Dhaka (13)
    ('Dhaka', 'Dhaka', '3026'),
    ('Dhaka', 'Faridpur', '3029'),
    ('Dhaka', 'Gazipur', '3033'),
    ('Dhaka', 'Gopalganj', '3035'),
    ('Dhaka', 'Kishoreganj', '3048'),
    ('Dhaka', 'Madaripur', '3054'),
    ('Dhaka', 'Manikganj', '3056'),
    ('Dhaka', 'Munshiganj', '3059'),
    ('Dhaka', 'Narayanganj', '3067'),
    ('Dhaka', 'Narsingdi', '3068'),
    ('Dhaka', 'Rajbari', '3082'),
    ('Dhaka', 'Shariatpur', '3086'),
    ('Dhaka', 'Tangail', '3093'),
    -- Khulna (10)
    ('Khulna', 'Bagerhat', '4001'),
    ('Khulna', 'Chuadanga', '4018'),
    ('Khulna', 'Jashore', '4041'),
    ('Khulna', 'Jhenaidah', '4044'),
    ('Khulna', 'Khulna', '4047'),
    ('Khulna', 'Kushtia', '4050'),
    ('Khulna', 'Magura', '4055'),
    ('Khulna', 'Meherpur', '4057'),
    ('Khulna', 'Narail', '4065'),
    ('Khulna', 'Satkhira', '4087'),
    -- Mymensingh (4)
    ('Mymensingh', 'Jamalpur', '4539'),
    ('Mymensingh', 'Mymensingh', '4561'),
    ('Mymensingh', 'Netrokona', '4572'),
    ('Mymensingh', 'Sherpur', '4589'),
    -- Rajshahi (8)
    ('Rajshahi', 'Bogura', '5010'),
    ('Rajshahi', 'Chapainawabganj', '5070'),
    ('Rajshahi', 'Joypurhat', '5038'),
    ('Rajshahi', 'Naogaon', '5064'),
    ('Rajshahi', 'Natore', '5069'),
    ('Rajshahi', 'Pabna', '5076'),
    ('Rajshahi', 'Rajshahi', '5081'),
    ('Rajshahi', 'Sirajganj', '5088'),
    -- Rangpur (8)
    ('Rangpur', 'Dinajpur', '5527'),
    ('Rangpur', 'Gaibandha', '5532'),
    ('Rangpur', 'Kurigram', '5549'),
    ('Rangpur', 'Lalmonirhat', '5552'),
    ('Rangpur', 'Nilphamari', '5573'),
    ('Rangpur', 'Panchagarh', '5577'),
    ('Rangpur', 'Rangpur', '5585'),
    ('Rangpur', 'Thakurgaon', '5594'),
    -- Sylhet (4)
    ('Sylhet', 'Habiganj', '6036'),
    ('Sylhet', 'Moulvibazar', '6058'),
    ('Sylhet', 'Sunamganj', '6090'),
    ('Sylhet', 'Sylhet', '6091')
) AS d("division_name", "name", "code")
JOIN div ON div."name" = d."division_name"
ON CONFLICT ("name") DO NOTHING;

-- 3. Representative Upazilas (key agricultural & sadar upazilas across all divisions)
WITH dist AS (
    SELECT "id", "name" FROM "districts"
)
INSERT INTO "upazilas" ("district_id", "name", "code")
SELECT dist."id", u."name", u."code"
FROM (VALUES
    ('Dhaka', 'Savar', '302672'),
    ('Dhaka', 'Dhamrai', '302614'),
    ('Dhaka', 'Keraniganj', '302638'),
    ('Gazipur', 'Gazipur Sadar', '303330'),
    ('Gazipur', 'Kapasia', '303336'),
    ('Gazipur', 'Sreepur', '303386'),
    ('Tangail', 'Tangail Sadar', '309395'),
    ('Tangail', 'Madhupur', '309357'),
    ('Mymensingh', 'Mymensingh Sadar', '456152'),
    ('Mymensingh', 'Trishal', '456194'),
    ('Mymensingh', 'Muktagachha', '456165'),
    ('Rajshahi', 'Paba', '508172'),
    ('Rajshahi', 'Godagari', '508134'),
    ('Rajshahi', 'Bagha', '508110'),
    ('Bogura', 'Bogura Sadar', '501020'),
    ('Bogura', 'Shibganj', '501094'),
    ('Bogura', 'Sherpur', '501088'),
    ('Naogaon', 'Naogaon Sadar', '506460'),
    ('Naogaon', 'Manda', '506447'),
    ('Rangpur', 'Rangpur Sadar', '558549'),
    ('Rangpur', 'Mithapukur', '558558'),
    ('Dinajpur', 'Dinajpur Sadar', '552764'),
    ('Dinajpur', 'Birganj', '552712'),
    ('Jashore', 'Jashore Sadar', '404147'),
    ('Jashore', 'Jhikargachha', '404123'),
    ('Khulna', 'Dumuria', '404730'),
    ('Khulna', 'Batiaghata', '404712'),
    ('Barishal', 'Barishal Sadar', '100651'),
    ('Barishal', 'Bakerganj', '100607'),
    ('Comilla', 'Comilla Adarsha Sadar', '201967'),
    ('Comilla', 'Chandina', '201927'),
    ('Chattogram', 'Hathazari', '201537'),
    ('Chattogram', 'Patiya', '201561'),
    ('Sylhet', 'Sylhet Sadar', '609162'),
    ('Sylhet', 'Golapganj', '609138'),
    ('Sunamganj', 'Sunamganj Sadar', '609089'),
    ('Sunamganj', 'Tahirpur', '609092')
) AS u("district_name", "name", "code")
JOIN dist ON dist."name" = u."district_name"
ON CONFLICT ("district_id", "name") DO NOTHING;

-- 4. Crops Catalogue
INSERT INTO "crops" ("name", "scientific_name") VALUES
    ('Rice (Paddy)', 'Oryza sativa'),
    ('Potato', 'Solanum tuberosum'),
    ('Wheat', 'Triticum aestivum'),
    ('Maize', 'Zea mays'),
    ('Tomato', 'Solanum lycopersicum'),
    ('Brinjal (Eggplant)', 'Solanum melongena'),
    ('Mango', 'Mangifera indica'),
    ('Jute', 'Corchorus capsularis'),
    ('Onion', 'Allium cepa'),
    ('Chili', 'Capsicum annuum')
ON CONFLICT ("name") DO NOTHING;

-- 5. Diseases Catalogue (linked to crops)
WITH c AS (
    SELECT "id", "name" FROM "crops"
)
INSERT INTO "diseases" ("crop_id", "name", "description")
SELECT c."id", dis."name", dis."description"
FROM (VALUES
    ('Rice (Paddy)', 'Rice Blast', 'Fungal disease (Magnaporthe oryzae) causing diamond-shaped lesions on leaves and neck rot.'),
    ('Rice (Paddy)', 'Bacterial Leaf Blight', 'Bacterial disease (Xanthomonas oryzae) causing yellowing and drying of leaf tips and margins.'),
    ('Rice (Paddy)', 'Sheath Blight', 'Fungal disease (Rhizoctonia solani) causing oval greenish-gray lesions on leaf sheaths.'),
    ('Rice (Paddy)', 'Brown Spot', 'Fungal disease (Bipolaris oryzae) producing circular to oval brown spots on leaves and grains.'),
    ('Potato', 'Late Blight', 'Oomycete disease (Phytophthora infestans) causing water-soaked dark lesions on leaves and tubers.'),
    ('Potato', 'Early Blight', 'Fungal disease (Alternaria solani) causing concentric target-board brown leaf spots.'),
    ('Wheat', 'Wheat Blast', 'Fungal disease (Magnaporthe oryzae pathotype Triticum) causing bleached spikes and shriveled grains.'),
    ('Wheat', 'Leaf Rust', 'Fungal disease (Puccinia triticina) causing orange-brown pustules on leaf blades.'),
    ('Maize', 'Northern Corn Leaf Blight', 'Fungal disease causing long elliptical grayish-green lesions on maize leaves.'),
    ('Tomato', 'Tomato Early Blight', 'Fungal disease causing dark concentric rings on older leaves and stems.'),
    ('Tomato', 'Tomato Yellow Leaf Curl Virus', 'Viral disease transmitted by whiteflies causing upward leaf curling and stunting.'),
    ('Brinjal (Eggplant)', 'Phomopsis Blight', 'Fungal disease causing sunken circular lesions on fruits and leaf spots.'),
    ('Mango', 'Mango Anthracnose', 'Fungal disease (Colletotrichum gloeosporioides) causing black sunken spots on leaves, panicles, and fruits.'),
    ('Jute', 'Stem Rot', 'Fungal disease (Macrophomina phaseolina) causing dark necrotic lesions on jute stems.'),
    ('Onion', 'Purple Blotch', 'Fungal disease (Alternaria porri) causing purplish sunken lesions on onion leaves.'),
    ('Chili', 'Chili Anthracnose (Dieback)', 'Fungal disease causing sunken lesions on chili pods and tip dieback.')
) AS dis("crop_name", "name", "description")
JOIN c ON c."name" = dis."crop_name"
ON CONFLICT DO NOTHING;

COMMIT;
