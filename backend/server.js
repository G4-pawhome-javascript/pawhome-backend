
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("./config/db");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "frontend")));

// Middleware - Verify JWT Token
function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;

    // Check if token exists
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Access denied. No token provided."
        });
    }

    // Get token from Authorization header
    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = decoded;

        next();

    } catch (error) {
        console.error("JWT verification error:", error.message);

        return res.status(401).json({
            message: "Invalid or expired token."
        });
    }
}


// Middleware - Check User Role
function authorizeRole(...allowedRoles) {
    return (req, res, next) => {

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Access forbidden. You do not have permission."
            });
        }

        next();
    };
}



// GET - Protected route (Test JWT)
app.get("/api/protected", verifyToken, (req, res) => {
    res.json({
        message: "You accessed a protected route!",
        user: req.user
    });
});

// Home route
app.get("/", (req, res) => {
    res.send("Welcome to PawHome API!");
});

// Test database connection
app.get("/test-db", async (req, res) => {
    try {
        const [rows] = await db.query("SELECT DATABASE() AS database_name");

        res.json({
            message: "Database connected successfully!",
            database: rows[0].database_name
        });

    } catch (error) {
        console.error("Database error:", error.message);

        res.status(500).json({
            message: "Database connection failed."
        });
    }
});

const PORT = process.env.PORT || 3000;

// GET all pets
app.get("/api/pets", async (req, res) => {
    try {
        const [pets] = await db.query(
            "SELECT * FROM pets WHERE status = 'available'"
        );

        res.json({
            message: "Pets retrieved successfully!",
            total: pets.length,
            data: pets
        });

    } catch (error) {
        console.error("Get pets error:", error.message);

        res.status(500).json({
            message: "Failed to retrieve pets."
        });
    }
});



// GET one pet by ID
app.get("/api/pets/:id", async (req, res) => {
    try {
        const petId = Number(req.params.id);

        // Check if ID is valid
        if (!Number.isInteger(petId) || petId < 1) {
            return res.status(400).json({
                message: "Invalid pet ID."
            });
        }

        // Find pet in database
        const [pets] = await db.query(
            "SELECT * FROM pets WHERE pet_id = ? AND status = 'available'",
            [petId]
        );

        // Check if pet exists
        if (pets.length === 0) {
            return res.status(404).json({
                message: "Pet not found or unavailable."
            });
        }

        res.json({
            message: "Pet retrieved successfully!",
            data: pets[0]
        });

    } catch (error) {
        console.error("Get pet error:", error.message);

        res.status(500).json({
            message: "Failed to retrieve pet."
        });
    }
});


// GET - Admin Only Route
app.get(
    "/api/admin",
    verifyToken,
    authorizeRole("shelter_admin"),
    (req, res) => {
        res.json({
            message: "Welcome Admin! You have permission.",
            user: req.user
        });
    }
);



// POST - Create a new pet
app.post("/api/pets",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const {
                name,
                species,
                breed,
                age,
                gender,
                size,
                description,
                health_info,
                vaccination_status,
                image_url,
                status
            } = req.body;

            // 1. Check required fields
            if (
                typeof name !== "string" ||
                !name.trim() ||
                typeof species !== "string" ||
                !species.trim()
            ) {
                return res.status(400).json({
                    message: "Name and species are required."
                });
            }

            // 2. Validate age
            if (
                age !== undefined &&
                age !== null &&
                (!Number.isInteger(age) || age < 0)
            ) {
                return res.status(400).json({
                    message: "Age must be a non-negative integer."
                });
            }

            // 3. Validate gender
            if (
                gender !== undefined &&
                gender !== null &&
                !["male", "female", "unknown"].includes(gender)
            ) {
                return res.status(400).json({
                    message: "Invalid gender."
                });
            }

            // 4. Validate size
            if (
                size !== undefined &&
                size !== null &&
                !["small", "medium", "large"].includes(size)
            ) {
                return res.status(400).json({
                    message: "Invalid pet size."
                });
            }

            // 5. Validate optional text fields
            const textFields = {
                breed,
                description,
                health_info,
                vaccination_status,
                image_url
            };

            for (const [field, value] of Object.entries(textFields)) {
                if (value !== undefined && value !== null &&
                    typeof value !== "string") {
                    return res.status(400).json({
                        message: `${field} must be text.`
                    });
                }
            }

            // Check VARCHAR limits
            if (
                (breed && breed.length > 100) ||
                (vaccination_status && vaccination_status.length > 100)
            ) {
                return res.status(400).json({
                    message: "Breed and vaccination status must not exceed 100 characters."
                });
            }

            // 6. Get creator ID from verified JWT
            const created_by = req.user.user_id;

            // 7. Insert pet into database
            const [result] = await db.query(
                `INSERT INTO pets
                (name, species, breed, age, gender, size,
                description, health_info, vaccination_status, image_url, status, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    name.trim(),
                    species.trim(),
                    breed ?? null,
                    age ?? null,
                    gender ?? null,
                    size ?? null,
                    description ?? null,
                    health_info ?? null,
                    vaccination_status ?? null,
                    image_url ?? null,
                    status && ["available", "pending", "adopted"].includes(status) ? status : "available",
                    created_by
                ]
            );

            // 8. Send success response
            res.status(201).json({
                message: "Pet created successfully!",
                pet_id: result.insertId
            });

        } catch (error) {
            console.error("Create pet error:", error);

            res.status(500).json({
                message: "Failed to create pet."
            });
        }
    }
);



// PUT - Update Adoption Application Status
app.put(
    "/api/applications/:id",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const applicationId = Number(req.params.id);
            const { status } = req.body;

            // Check ID
            if (!Number.isInteger(applicationId) || applicationId < 1) {
                return res.status(400).json({
                    message: "Invalid application ID."
                });
            }

            // Check status
            const allowedStatuses = ["pending", "approved", "rejected"];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    message: "Invalid application status."
                });
            }

            // Update application status
            const [result] = await db.query(
                "UPDATE adoption_applications SET status = ? WHERE application_id = ?",
                [status, applicationId]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Application not found."
                });
            }

            res.json({
                message: "Application status updated successfully!"
            });

        } catch (error) {
            console.error("Update application error:", error.message);

            res.status(500).json({
                message: "Failed to update application."
            });
        }
    }
);





// DELETE - Remove a pet (Admin only)
app.delete(
    "/api/pets/:id",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            // 1. Validate pet ID
            const petId = Number(req.params.id);

            if (!Number.isInteger(petId) || petId < 1) {
                return res.status(400).json({
                    message: "Invalid pet ID."
                });
            }

            // 2. Delete pet
            const [result] = await db.query(
                "DELETE FROM pets WHERE pet_id = ?",
                [petId]
            );

            // 3. Check whether pet exists
            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: "Pet not found."
                });
            }

            // 4. Success response
            res.json({
                message: "Pet deleted successfully!"
            });

        } catch (error) {
            console.error("Delete pet error:", error);

            // 5. Handle foreign key restriction
            if (error.code === "ER_ROW_IS_REFERENCED_2") {
                return res.status(409).json({
                    message: "Cannot delete this pet because adoption applications are linked to it."
                });
            }

            res.status(500).json({
                message: "Failed to delete pet."
            });
        }
    }
);





// POST - Submit an adoption application
app.post(
    "/api/applications",
    verifyToken,
    authorizeRole("adopter"),
    async (req, res) => {
        try {
            // 1. Get applicant ID from verified JWT
            const user_id = req.user.user_id;

            const { pet_id, message } = req.body;

            // 2. Validate pet ID
            const petId = Number(pet_id);

            if (
                pet_id === undefined ||
                pet_id === null ||
                pet_id === "" ||
                !Number.isInteger(petId) ||
                petId < 1
            ) {
                return res.status(400).json({
                    message: "A valid pet ID is required."
                });
            }

            // 3. Validate message
            if (
                message !== undefined &&
                message !== null &&
                typeof message !== "string"
            ) {
                return res.status(400).json({
                    message: "Application message must be text."
                });
            }

            // 4. Check duplicate application
            const [existingApplications] = await db.query(
                `SELECT application_id
                 FROM adoption_applications
                 WHERE user_id = ? AND pet_id = ?`,
                [user_id, petId]
            );

            if (existingApplications.length > 0) {
                return res.status(409).json({
                    message: "You have already applied for this pet."
                });
            }

            // 5. Check pet availability
            const [pets] = await db.query(
                `SELECT pet_id
                 FROM pets
                 WHERE pet_id = ? AND status = 'available'`,
                [petId]
            );

            if (pets.length === 0) {
                return res.status(404).json({
                    message: "Pet not found or unavailable."
                });
            }

            // 6. Create application
            const [result] = await db.query(
                `INSERT INTO adoption_applications
                 (user_id, pet_id, message)
                 VALUES (?, ?, ?)`,
                [user_id, petId, message?.trim() || null]
            );

            // 7. Success response
            res.status(201).json({
                message: "Adoption application submitted successfully!",
                application_id: result.insertId,
                status: "pending"
            });

        } catch (error) {
            console.error("Submit application error:", error);

            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    message: "You have already applied for this pet."
                });
            }

            if (error.code === "ER_NO_REFERENCED_ROW_2") {
                return res.status(404).json({
                    message: "Pet or user not found."
                });
            }

            res.status(500).json({
                message: "Failed to submit adoption application."
            });
        }
    }
);




// GET - Retrieve all adoption applications
app.get(
    "/api/applications",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const [applications] = await db.query(
                `SELECT
                    application_id,
                    user_id,
                    pet_id,
                    message,
                    status,
                    applied_at
                 FROM adoption_applications
                 ORDER BY applied_at DESC`
            );

            res.status(200).json({
                message: "Applications retrieved successfully!",
                total: applications.length,
                data: applications
            });

        } catch (error) {
            console.error("Get applications error:", error);

            res.status(500).json({
                message: "Failed to retrieve applications."
            });
        }
    }
);




// GET - Retrieve one application by ID
app.get(
    "/api/applications/:id",
    verifyToken,
    authorizeRole("adopter", "shelter_admin"),
    async (req, res) => {
        try {
            const applicationId = Number(req.params.id);

            // 1. Validate application ID
            if (
                !Number.isInteger(applicationId) ||
                applicationId < 1
            ) {
                return res.status(400).json({
                    message: "Invalid application ID."
                });
            }

            // 2. Find application
            const [applications] = await db.query(
                `SELECT
                    application_id,
                    user_id,
                    pet_id,
                    message,
                    status,
                    applied_at
                 FROM adoption_applications
                 WHERE application_id = ?`,
                [applicationId]
            );

            // 3. Check if application exists
            if (applications.length === 0) {
                return res.status(404).json({
                    message: "Application not found."
                });
            }

            const application = applications[0];

            // 4. Check permission
            if (
                req.user.role === "adopter" &&
                req.user.user_id !== application.user_id
            ) {
                return res.status(403).json({
                    message: "Access forbidden. You cannot view this application."
                });
            }

            // 5. Return application
            res.status(200).json({
                message: "Application retrieved successfully!",
                data: application
            });

        } catch (error) {
            console.error("Get application error:", error);

            res.status(500).json({
                message: "Failed to retrieve application."
            });
        }
    }
);


// PUT - Update application status
app.put(
    "/api/applications/:id",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const applicationId = Number(req.params.id);
            const { status } = req.body;

            // 1. Validate application ID
            if (
                !Number.isInteger(applicationId) ||
                applicationId < 1
            ) {
                return res.status(400).json({
                    message: "Invalid application ID."
                });
            }

            // 2. Validate status
            if (
                typeof status !== "string" ||
                !["pending", "approved", "rejected"].includes(status)
            ) {
                return res.status(400).json({
                    message: "Invalid application status."
                });
            }

            // 3. Check if application exists
            const [applications] = await db.query(
                `SELECT application_id
                 FROM adoption_applications
                 WHERE application_id = ?`,
                [applicationId]
            );

            if (applications.length === 0) {
                return res.status(404).json({
                    message: "Application not found."
                });
            }

            // 4. Update application status
            await db.query(
                `UPDATE adoption_applications
                 SET status = ?
                 WHERE application_id = ?`,
                [status, applicationId]
            );

            // 5. Return success
            res.status(200).json({
                message: "Application status updated successfully!",
                application_id: applicationId,
                status: status
            });

        } catch (error) {
            console.error("Update application error:", error);

            res.status(500).json({
                message: "Failed to update application status."
            });
        }
    }
);


// GET - Get applications by user ID
app.get(
    "/api/users/:userId/applications",
    verifyToken,
    authorizeRole("adopter", "shelter_admin"),
    async (req, res) => {
        try {
            const userId = Number(req.params.userId);

            // 1. Validate user ID
            if (!Number.isInteger(userId) || userId < 1) {
                return res.status(400).json({
                    message: "Invalid user ID."
                });
            }

            // 2. Check permission
            if (
                req.user.role === "adopter" &&
                req.user.user_id !== userId
            ) {
                return res.status(403).json({
                    message: "Access forbidden. You cannot view this user's applications."
                });
            }

            // 3. Retrieve user's applications
            const [applications] = await db.query(
                `SELECT
                    application_id,
                    user_id,
                    pet_id,
                    message,
                    status,
                    applied_at
                 FROM adoption_applications
                 WHERE user_id = ?
                 ORDER BY applied_at DESC`,
                [userId]
            );

            // 4. Return applications
            res.status(200).json({
                message: "User applications retrieved successfully!",
                total: applications.length,
                data: applications
            });

        } catch (error) {
            console.error("Get user applications error:", error);

            res.status(500).json({
                message: "Failed to retrieve user applications."
            });
        }
    }
);


// GET - Get applications by pet ID
app.get(
    "/api/pets/:petId/applications",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const petId = Number(req.params.petId);

            // 1. Validate pet ID
            if (!Number.isInteger(petId) || petId < 1) {
                return res.status(400).json({
                    message: "Invalid pet ID."
                });
            }

            // 2. Check if pet exists
            const [pets] = await db.query(
                "SELECT pet_id FROM pets WHERE pet_id = ?",
                [petId]
            );

            if (pets.length === 0) {
                return res.status(404).json({
                    message: "Pet not found."
                });
            }

            // 3. Retrieve applications
            const [applications] = await db.query(
                `SELECT
                    application_id,
                    user_id,
                    pet_id,
                    message,
                    status,
                    applied_at
                 FROM adoption_applications
                 WHERE pet_id = ?
                 ORDER BY applied_at DESC`,
                [petId]
            );

            // 4. Return applications
            res.status(200).json({
                message: "Pet applications retrieved successfully!",
                total: applications.length,
                data: applications
            });

        } catch (error) {
            console.error("Get pet applications error:", error);

            res.status(500).json({
                message: "Failed to retrieve pet applications."
            });
        }
    }
);



// POST - Register a new user
app.post("/api/register", async (req, res) => {
    try {
        const { full_name, email, password, phone } = req.body;

        // Check required fields
        if (
            typeof full_name !== "string" ||
            !full_name.trim() ||
            typeof email !== "string" ||
            !email.trim() ||
            typeof password !== "string" ||
            !password
        ) {
            return res.status(400).json({
                message: "Full name, email, and password are required."
            });
        }

        // Clean user input
        const cleanName = full_name.trim();
        const cleanEmail = email.trim().toLowerCase();

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(cleanEmail)) {
            return res.status(400).json({
                message: "Invalid email format."
            });
        }

        // Check password length
        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters."
            });
        }

        // Check if email already exists
        const [existingUsers] = await db.query(
            "SELECT user_id FROM users WHERE email = ?",
            [cleanEmail]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                message: "Email already registered."
            });
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Public registration always creates an adopter
        const [result] = await db.query(
            `INSERT INTO users
            (full_name, email, password_hash, role, phone)
            VALUES (?, ?, ?, ?, ?)`,
            [
                cleanName,
                cleanEmail,
                passwordHash,
                "adopter",
                phone || null
            ]
        );

        res.status(201).json({
            message: "User registered successfully!",
            user_id: result.insertId
        });

    } catch (error) {
        console.error("Register user error:", error);

        // Handle duplicate email database error
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "Email already registered."
            });
        }

        res.status(500).json({
            message: "Failed to register user."
        });
    }
});


// POST - Login user
app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : email;

        // Check required fields
        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required."
            });
        }

        // Find user by email
        const [users] = await db.query(
            "SELECT * FROM users WHERE email = ?",
            [cleanEmail]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "User not found."
            });
        }

        const user = users[0];

        // Check password
        const isPasswordCorrect = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!isPasswordCorrect) {
            return res.status(401).json({
                message: "Incorrect password."
            });
        }

        // Create JWT token
        const token = jwt.sign(
            {
                user_id: user.user_id,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1h"
            }
        );

        // Login successful
        res.json({
            message: "Login successful!",
            token: token,
            user: {
                user_id: user.user_id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            message: "Login failed."
        });
    }
});


// GET - Get all users (Admin only)
app.get(
    "/api/users",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            const [users] = await db.query(
                `SELECT user_id, full_name, email, role, phone, created_at
                 FROM users
                 ORDER BY user_id ASC`
            );

            res.json({
                message: "Users retrieved successfully!",
                total: users.length,
                data: users
            });

        } catch (error) {
            console.error("Get all users error:", error);

            res.status(500).json({
                message: "Failed to retrieve users."
            });
        }
    }
);



// GET - Get user by ID
app.get("/api/users/:id", verifyToken, async (req, res) => {
    try {
        const userId = Number(req.params.id);

        // Check user ID
        if (!Number.isInteger(userId) || userId < 1) {
            return res.status(400).json({
                message: "Invalid user ID."
            });
        }
        // Check permission
        if (
            req.user.role !== "shelter_admin" &&
            req.user.user_id !== userId
        ) {
            return res.status(403).json({
                message: "Access forbidden. You cannot view this user's profile."
            });
        }

        // Find user
        const [users] = await db.query(
            `SELECT user_id, full_name, email, role, phone, created_at
             FROM users
             WHERE user_id = ?`,
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "User not found."
            });
        }

        res.json({
            message: "User retrieved successfully!",
            data: users[0]
        });

    } catch (error) {
        console.error("Get user error:", error);

        res.status(500).json({
            message: "Failed to retrieve user."
        });
    }
});


// PUT - Update user profile
app.put("/api/users/:id", verifyToken, async (req, res) => {
    try {
        const userId = Number(req.params.id);
        const { full_name, phone } = req.body;

        // Check user ID
        if (!Number.isInteger(userId) || userId < 1) {
            return res.status(400).json({
                message: "Invalid user ID."
            });
        }

        // Check required field
        if (!full_name || !full_name.trim()) {
            return res.status(400).json({
                message: "Full name is required."
            });
        }
        // Check permission
        if (
            req.user.role !== "shelter_admin" &&
            req.user.user_id !== userId
        ) {
            return res.status(403).json({
                message: "Access forbidden. You cannot update this user's profile."
            });
        }

        // Check if user exists
        const [users] = await db.query(
            "SELECT * FROM users WHERE user_id = ?",
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: "User not found."
            });
        }

        // Update user profile
        await db.query(
            `UPDATE users
             SET full_name = ?, phone = ?
             WHERE user_id = ?`,
            [full_name.trim(), phone || null, userId]
        );

        res.json({
            message: "User profile updated successfully!",
            user_id: userId
        });

    } catch (error) {
        console.error("Update user error:", error);

        res.status(500).json({
            message: "Failed to update user profile."
        });
    }
});





// PUT - Update pet by ID (Admin only)
app.put(
    "/api/pets/:id",
    verifyToken,
    authorizeRole("shelter_admin"),
    async (req, res) => {
        try {
            // 1. Validate pet ID
            const petId = Number(req.params.id);

            if (!Number.isInteger(petId) || petId < 1) {
                return res.status(400).json({
                    message: "Invalid pet ID."
                });
            }

            // 2. Allowed fields
            const allowedFields = [
                "name",
                "species",
                "breed",
                "age",
                "gender",
                "size",
                "description",
                "health_info",
                "vaccination_status",
                "image_url",
                "status"
            ];

            const updates = Object.keys(req.body);

            // 3. Check empty body
            if (updates.length === 0) {
                return res.status(400).json({
                    message: "Please provide at least one field to update."
                });
            }

            // 4. Reject unknown fields
            const invalidFields = updates.filter(
                field => !allowedFields.includes(field)
            );

            if (invalidFields.length > 0) {
                return res.status(400).json({
                    message: "Invalid update fields.",
                    fields: invalidFields
                });
            }

            // 5. Validate name
            if (
                "name" in req.body &&
                (typeof req.body.name !== "string" ||
                 !req.body.name.trim() ||
                 req.body.name.trim().length > 100)
            ) {
                return res.status(400).json({
                    message: "Name must be text between 1 and 100 characters."
                });
            }

            // 6. Validate species
            if (
                "species" in req.body &&
                (typeof req.body.species !== "string" ||
                 !req.body.species.trim() ||
                 req.body.species.trim().length > 50)
            ) {
                return res.status(400).json({
                    message: "Species must be text between 1 and 50 characters."
                });
            }

            // 7. Validate age
            if (
                "age" in req.body &&
                req.body.age !== null &&
                (!Number.isInteger(req.body.age) || req.body.age < 0)
            ) {
                return res.status(400).json({
                    message: "Age must be a non-negative integer."
                });
            }

            // 8. Validate gender
            if (
                "gender" in req.body &&
                req.body.gender !== null &&
                !["male", "female", "unknown"].includes(req.body.gender)
            ) {
                return res.status(400).json({
                    message: "Invalid gender."
                });
            }

            // 9. Validate size
            if (
                "size" in req.body &&
                req.body.size !== null &&
                !["small", "medium", "large"].includes(req.body.size)
            ) {
                return res.status(400).json({
                    message: "Invalid pet size."
                });
            }

            // 10. Validate status
            if (
                "status" in req.body &&
                !["available", "pending", "adopted"].includes(req.body.status)
            ) {
                return res.status(400).json({
                    message: "Invalid pet status."
                });
            }

            // 11. Validate text fields
            const textFields = [
                "breed",
                "description",
                "health_info",
                "vaccination_status",
                "image_url"
            ];

            for (const field of textFields) {
                const value = req.body[field];

                if (
                    field in req.body &&
                    value !== null &&
                    typeof value !== "string"
                ) {
                    return res.status(400).json({
                        message: `${field} must be text.`
                    });
                }
            }

            // 12. Check text length
            if (
                ("breed" in req.body &&
                    req.body.breed !== null &&
                    req.body.breed.length > 100) ||
                ("vaccination_status" in req.body &&
                    req.body.vaccination_status !== null &&
                    req.body.vaccination_status.length > 100)
            ) {
                return res.status(400).json({
                    message: "Breed and vaccination status must not exceed 100 characters."
                });
            }

            // 13. Check whether pet exists
            const [pets] = await db.query(
                "SELECT pet_id FROM pets WHERE pet_id = ?",
                [petId]
            );

            if (pets.length === 0) {
                return res.status(404).json({
                    message: "Pet not found."
                });
            }

            // 14. Prepare fields and values
            const values = updates.map(field => {
                const value = req.body[field];

                return typeof value === "string" &&
                    ["name", "species"].includes(field)
                    ? value.trim()
                    : value;
            });

            const setClause = updates
                .map(field => `${field} = ?`)
                .join(", ");

            // 15. Update pet
            await db.query(
                `UPDATE pets SET ${setClause} WHERE pet_id = ?`,
                [...values, petId]
            );

            res.json({
                message: "Pet updated successfully!"
            });

        } catch (error) {
            console.error("Update pet error:", error);

            res.status(500).json({
                message: "Server error."
            });
        }
    }
);




app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
