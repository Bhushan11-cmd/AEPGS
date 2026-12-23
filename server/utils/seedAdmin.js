require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const SystemSetting = require('../models/SystemSetting');

const seedAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@examgen.edu').toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123456';
    const adminName = process.env.ADMIN_NAME || 'System Administrator';

    let admin = await User.findOne({ email: adminEmail, role: 'admin' });
    if (!admin) {
      const passwordHash = await User.hashPassword(adminPassword);
      admin = await User.create({
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: 'admin',
        approvalStatus: 'approved',
        accountStatus: 'active',
        designation: 'System Administrator',
      });
      console.log(`Initial Admin provisioned: ${admin.email}`);
    } else {
      console.log(`Admin already exists: ${admin.email}`);
    }

    const existingSettings = await SystemSetting.findOne({ key: 'global' });
    if (!existingSettings) {
      await SystemSetting.create({
        key: 'global',
        institutionName: 'University Department of Computer Science',
        academicYear: '2025-26',
        updatedBy: admin._id,
      });
      console.log('Default global SystemSetting initialized.');
    }

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Seed Admin Error:', err);
    process.exit(1);
  }
};

seedAdmin();
