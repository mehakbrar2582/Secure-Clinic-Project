-- ============================================================
-- SecureClinic Database Schema
-- Microsoft SQL Server (SSMS)
-- ============================================================

USE master;
GO

-- Create database if it doesn't exist
IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = 'SecureClinicDB')
BEGIN
    CREATE DATABASE SecureClinicDB;
END
GO

USE SecureClinicDB;
GO

-- ============================================================
-- TABLE 1: Users (all roles stored here)
-- ============================================================
IF OBJECT_ID('dbo.AuditLogs', 'U') IS NOT NULL DROP TABLE dbo.AuditLogs;
IF OBJECT_ID('dbo.MedicalDocuments', 'U') IS NOT NULL DROP TABLE dbo.MedicalDocuments;
IF OBJECT_ID('dbo.Appointments', 'U') IS NOT NULL DROP TABLE dbo.Appointments;
IF OBJECT_ID('dbo.Doctors', 'U') IS NOT NULL DROP TABLE dbo.Doctors;
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL DROP TABLE dbo.Users;
GO

CREATE TABLE Users (
    UserID       INT IDENTITY(1,1) PRIMARY KEY,
    FullName     NVARCHAR(100)  NOT NULL,
    Email        NVARCHAR(150)  UNIQUE NOT NULL,
    PasswordHash NVARCHAR(255)  NOT NULL,
    Role         NVARCHAR(20)   NOT NULL CHECK (Role IN ('patient','doctor','admin')),
    IsActive     BIT            DEFAULT 1,
    CreatedAt    DATETIME       DEFAULT GETDATE(),
    LastLoginAt  DATETIME       NULL
);
GO

-- ============================================================
-- TABLE 2: Doctors (extends Users)
-- ============================================================
CREATE TABLE Doctors (
    DoctorID      INT IDENTITY(1,1) PRIMARY KEY,
    UserID        INT NOT NULL FOREIGN KEY REFERENCES Users(UserID) ON DELETE CASCADE,
    Specialty     NVARCHAR(100) NOT NULL,
    Bio           NVARCHAR(500),
    AvailableDays NVARCHAR(100)   -- e.g. 'Mon,Tue,Wed'
);
GO

-- ============================================================
-- TABLE 3: Appointments
-- ============================================================
CREATE TABLE Appointments (
    AppointmentID   INT IDENTITY(1,1) PRIMARY KEY,
    PatientID       INT NOT NULL FOREIGN KEY REFERENCES Users(UserID),
    DoctorID        INT NOT NULL FOREIGN KEY REFERENCES Doctors(DoctorID),
    AppointmentDate DATE NOT NULL,
    TimeSlot        NVARCHAR(20) NOT NULL,
    Status          NVARCHAR(20) DEFAULT 'pending'
                    CHECK (Status IN ('pending','confirmed','cancelled','completed')),
    Notes           NVARCHAR(500),
    CreatedAt       DATETIME DEFAULT GETDATE()
);
GO

-- ============================================================
-- TABLE 4: MedicalDocuments
-- ============================================================
CREATE TABLE MedicalDocuments (
    DocumentID       INT IDENTITY(1,1) PRIMARY KEY,
    UploaderID       INT NOT NULL FOREIGN KEY REFERENCES Users(UserID),
    AppointmentID    INT NULL FOREIGN KEY REFERENCES Appointments(AppointmentID),
    StoredFileName   NVARCHAR(255) NOT NULL,   -- UUID-renamed file on disk
    OriginalFileName NVARCHAR(255) NOT NULL,
    MimeType         NVARCHAR(100) NOT NULL,
    FileSizeBytes    INT           NOT NULL,
    UploadedAt       DATETIME      DEFAULT GETDATE()
);
GO

-- ============================================================
-- TABLE 5: AuditLogs
-- ============================================================
CREATE TABLE AuditLogs (
    LogID      INT IDENTITY(1,1) PRIMARY KEY,
    UserID     INT NULL,           -- NULL for anonymous actions (failed login attempts)
    Action     NVARCHAR(100) NOT NULL,
    TargetType NVARCHAR(50),
    TargetID   INT NULL,
    IPAddress  NVARCHAR(50),
    UserAgent  NVARCHAR(300),
    Timestamp  DATETIME DEFAULT GETDATE()
);
GO

-- ============================================================
-- INDEXES for performance
-- ============================================================
CREATE INDEX IX_Appointments_PatientID ON Appointments(PatientID);
CREATE INDEX IX_Appointments_DoctorID  ON Appointments(DoctorID);
CREATE INDEX IX_Appointments_Date      ON Appointments(AppointmentDate);
CREATE INDEX IX_AuditLogs_UserID       ON AuditLogs(UserID);
CREATE INDEX IX_AuditLogs_Timestamp    ON AuditLogs(Timestamp);
CREATE INDEX IX_MedicalDocuments_Uploader ON MedicalDocuments(UploaderID);
GO

-- ============================================================
-- SEED DATA
-- All passwords are bcrypt hashed at cost factor 12:
--   admin123!      -> $2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/KtKBt.g3a
--   Doctor@123!    -> $2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/VTmFLm7.DVQNq.HEe
--   Patient@123!   -> $2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W
-- ============================================================

-- Admin user (1)
INSERT INTO Users (FullName, Email, PasswordHash, Role) VALUES
('System Admin', 'admin@secureclinic.com',
 '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/KtKBt.g3a',
 'admin');

-- Doctor users (3)
INSERT INTO Users (FullName, Email, PasswordHash, Role) VALUES
('Dr. Bhullar Bedi', 'dr.bhullar@secureclinic.com',
 '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/VTmFLm7.DVQNq.HEe',
 'doctor'),
('Dr. Harkirat Brar', 'dr.brar@secureclinic.com',
 '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/VTmFLm7.DVQNq.HEe',
 'doctor'),
('Dr. Major Iqbal', 'dr.iqbal@secureclinic.com',
 '$2b$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/VTmFLm7.DVQNq.HEe',
 'doctor');

-- Patient users (5)
INSERT INTO Users (FullName, Email, PasswordHash, Role) VALUES
('Ansh Parmar', 'ansh@secureclinic.com',
 '$2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W',
 'patient'),
('Tanmay Mevada', 'tanmay@secureclinic.com',
 '$2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W',
 'patient'),
('Jashan Gasthord', 'jashan@secureclinic.com',
 '$2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W',
 'patient'),
('Khushpreet Kaur', 'khushpreet@secureclinic.com',
 '$2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W',
 'patient'),
('Ayushi Kumari', 'ayushi@secureclinic.com',
 '$2b$12$X4.VnJm7UQGqxhN1aV5NyOh9UQfFZ/rP.M9y8G.kq7c5/vFNJmO1W',
 'patient');
GO

-- Doctor profiles linked to Users
INSERT INTO Doctors (UserID, Specialty, Bio, AvailableDays) VALUES
(2, 'Cardiology',
 'Dr. Bhullar Bedi has 15 years of experience in cardiovascular medicine and interventional cardiology.',
 'Mon,Tue,Wed,Thu`'),
(3, 'General Practice',
 'Dr. Harkirat Brar is a board-certified GP specializing in preventive care and chronic disease management.',
 'Mon,Wed,Fri'),
(4, 'Dermatology',
 'Dr. Major Iqbal specializes in medical and cosmetic dermatology with expertise in skin cancer detection.',
 'Tue,Thu,Fri');
GO

-- Sample appointments
INSERT INTO Appointments (PatientID, DoctorID, AppointmentDate, TimeSlot, Status, Notes) VALUES
(5, 1, DATEADD(day,  2, CAST(GETDATE() AS DATE)), '09:00 AM', 'confirmed',  'Annual checkup'),
(6, 2, DATEADD(day,  3, CAST(GETDATE() AS DATE)), '10:30 AM', 'pending',    'Back pain consultation'),
(7, 1, DATEADD(day,  5, CAST(GETDATE() AS DATE)), '02:00 PM', 'pending',    'Follow-up on ECG results'),
(8, 3, DATEADD(day,  1, CAST(GETDATE() AS DATE)), '11:00 AM', 'confirmed',  'Skin rash evaluation'),
(9, 2, DATEADD(day, -2, CAST(GETDATE() AS DATE)), '09:30 AM', 'completed',  'Routine physical'),
(5, 3, DATEADD(day,  7, CAST(GETDATE() AS DATE)), '03:30 PM', 'pending',    NULL);
GO

-- Seed AuditLog entry
INSERT INTO AuditLogs (UserID, Action, TargetType, TargetID, IPAddress, UserAgent) VALUES
(1, 'SYSTEM_INIT', 'Database', NULL, '127.0.0.1', 'seed-script/1.0');
GO

PRINT 'SecureClinicDB schema and seed data created successfully.';
GO