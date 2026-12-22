
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("./config/db");

const app = express();

app.use(cors());
app.use(express.json());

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
        return res.status(401).json({
            message: "Invalid or expired token."
        });
    }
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
            "SELECT * FROM pets"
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
            "SELECT * FROM pets WHERE pet_id = ?",
            [petId]
        );

        // Check if pet exists
        if (pets.length === 0) {
            return res.status(404).json({
                message: "Pet not found."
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


// POST - Create a new pet
app.post("/api/pets", async (req, res) => {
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
            created_by
        } = req.body;

        // Check required fields
        if (!name || !species || !created_by) {
            return res.status(400).json({
                message: "Name, species, and created_by are required."
            });
        }

        // Insert pet into database
        const [result] = await db.query(
            `INSERT INTO pets
            (name, species, breed, age, gender, size,
            description, health_info, vaccination_status, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                name,
                species,
                breed,
                age,
                gender,
                size,
                description,
                health_info,
                vaccination_status,
                created_by
            ]
        );

        // Send success response
        res.status(201).json({
            message: "Pet created successfully!",
            pet_id: result.insertId
        });

    } catch (error) {
        console.error("Create pet error:", error.message);

        res.status(500).json({
            message: "Failed to create pet."
        });
    }
});


// PUT - Update a pet
app.put("/api/pets/:id", async (req, res) => {
    try {
        const petId = Number(req.params.id);

        const { age } = req.body;

        // Check ID
        if (!Number.isInteger(petId) || petId < 1) {
            return res.status(400).json({
                message: "Invalid pet ID."
            });
        }

        // Update pet age
        const [result] = await db.query(
            "UPDATE pets SET age = ? WHERE pet_id = ?",
            [age, petId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Pet not found."
            });
        }

        res.json({
            message: "Pet updated successfully!"
        });

    } catch (error) {
        console.error("Update pet error:", error.message);

        res.status(500).json({
            message: "Failed to update pet."
        });
    }
});



// DELETE - Remove a pet
app.delete("/api/pets/:id", async (req, res) => {
    try {
        const petId = Number(req.params.id);

        // Check if ID is valid
        if (!Number.isInteger(petId) || petId < 1) {
            return res.status(400).json({
                message: "Invalid pet ID."
            });
        }

        // Delete pet from database
        const [result] = await db.query(
            "DELETE FROM pets WHERE pet_id = ?",
            [petId]
        );

        // Check if pet exists
        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Pet not found."
            });
        }

        res.json({
            message: "Pet deleted successfully!"
        });

    } catch (error) {
        console.error("Delete pet error:", error.message);

        res.status(500).json({
            message: "Failed to delete pet."
        });
    }
});



// POST - Submit an adoption application
app.post("/api/applications", async (req, res) => {
    try {
        const { user_id, pet_id, message } = req.body;

        // Check required fields
        if (!user_id || !pet_id) {
            return res.status(400).json({
                message: "User ID and Pet ID are required."
            });
        }


        // Check for duplicate application
        const [existingApplications] = await db.query(
            `SELECT * FROM adoption_applications
     WHERE user_id = ? AND pet_id = ?`,
            [user_id, pet_id]
        );

        if (existingApplications.length > 0) {
            return res.status(409).json({
                message: "You have already applied for this pet."
            });
        }


        // Check if pet exists and is available
        const [pets] = await db.query(
            "SELECT * FROM pets WHERE pet_id = ? AND status = 'available'",
            [pet_id]
        );

        if (pets.length === 0) {
            return res.status(404).json({
                message: "Pet not found or unavailable."
            });
        }

        // Create application
        const [result] = await db.query(
            `INSERT INTO adoption_applications
            (user_id, pet_id, message)
            VALUES (?, ?, ?)`,
            [user_id, pet_id, message || null]
        );

        res.status(201).json({
            message: "Adoption application submitted successfully!",
            application_id: result.insertId,
            status: "pending"
        });

    } catch (error) {
        console.error("Submit application error:", error);

        res.status(500).json({
            message: "Failed to submit adoption application."
        });
    }
});



// GET - Retrieve all adoption applications
app.get("/api/applications", async (req, res) => {
    try {
        const [applications] = await db.query(
            "SELECT * FROM adoption_applications"
        );

        res.json({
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
});




// GET - Retrieve one application by ID
app.get("/api/applications/:id", async (req, res) => {
    try {
        const applicationId = Number(req.params.id);

        // Check if ID is valid
        if (!Number.isInteger(applicationId) || applicationId < 1) {
            return res.status(400).json({
                message: "Invalid application ID."
            });
        }

        // Find application in database
        const [applications] = await db.query(
            "SELECT * FROM adoption_applications WHERE application_id = ?",
            [applicationId]
        );

        // Check if application exists
        if (applications.length === 0) {
            return res.status(404).json({
                message: "Application not found."
            });
        }

        res.json({
            message: "Application retrieved successfully!",
            data: applications[0]
        });

    } catch (error) {
        console.error("Get application error:", error);

        res.status(500).json({
            message: "Failed to retrieve application."
        });
    }
});



// PUT - Update application status
app.put("/api/applications/:id", async (req, res) => {
    try {
        const applicationId = Number(req.params.id);
        const { status } = req.body;

        // Check application ID
        if (!Number.isInteger(applicationId) || applicationId < 1) {
            return res.status(400).json({
                message: "Invalid application ID."
            });
        }

        // Check status value
        if (!["pending", "approved", "rejected"].includes(status)) {
            return res.status(400).json({
                message: "Invalid application status."
            });
        }

        // Update application
        const [result] = await db.query(
            "UPDATE adoption_applications SET status = ? WHERE application_id = ?",
            [status, applicationId]
        );

        // Check if application exists
        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Application not found."
            });
        }

        res.json({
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
});


// GET - Get applications by user ID
app.get("/api/users/:userId/applications", async (req, res) => {
    try {
        const userId = Number(req.params.userId);

        // Check user ID
        if (!Number.isInteger(userId) || userId < 1) {
            return res.status(400).json({
                message: "Invalid user ID."
            });
        }

        // Get applications
        const [applications] = await db.query(
            `SELECT * FROM adoption_applications
             WHERE user_id = ?`,
            [userId]
        );

        res.json({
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
});


// GET - Get applications by pet ID
app.get("/api/pets/:petId/applications", async (req, res) => {
    try {
        const petId = Number(req.params.petId);

        // Check pet ID
        if (!Number.isInteger(petId) || petId < 1) {
            return res.status(400).json({
                message: "Invalid pet ID."
            });
        }

        // Check if pet exists
        const [pets] = await db.query(
            "SELECT * FROM pets WHERE pet_id = ?",
            [petId]
        );

        if (pets.length === 0) {
            return res.status(404).json({
                message: "Pet not found."
            });
        }

        // Get applications
        const [applications] = await db.query(
            `SELECT * FROM adoption_applications
             WHERE pet_id = ?`,
            [petId]
        );

        res.json({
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
});


// POST - Register a new user
app.post("/api/register", async (req, res) => {
    try {
        const { full_name, email, password, role, phone } = req.body;

        // Check required fields
        if (!full_name || !email || !password || !role) {
            return res.status(400).json({
                message: "Full name, email, password, and role are required."
            });
        }

        // Check valid role
        if (!["adopter", "shelter_admin"].includes(role)) {
            return res.status(400).json({
                message: "Invalid user role."
            });
        }

        // Check if email already exists
        const [existingUsers] = await db.query(
            "SELECT * FROM users WHERE email = ?",
            [email]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                message: "Email already registered."
            });
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);

        // Create user
        const [result] = await db.query(
            `INSERT INTO users
            (full_name, email, password_hash, role, phone)
            VALUES (?, ?, ?, ?, ?)`,
            [full_name, email, passwordHash, role, phone || null]
        );

        res.status(201).json({
            message: "User registered successfully!",
            user_id: result.insertId
        });

    } catch (error) {
        console.error("Register user error:", error);

        res.status(500).json({
            message: "Failed to register user."
        });
    }
});


// POST - Login user
app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        // Check required fields
        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required."
            });
        }

        // Find user by email
        const [users] = await db.query(
            "SELECT * FROM users WHERE email = ?",
            [email]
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


// GET - Get user by ID
app.get("/api/users/:id", async (req, res) => {
    try {
        const userId = Number(req.params.id);

        // Check user ID
        if (!Number.isInteger(userId) || userId < 1) {
            return res.status(400).json({
                message: "Invalid user ID."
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
app.put("/api/users/:id", async (req, res) => {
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


app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
