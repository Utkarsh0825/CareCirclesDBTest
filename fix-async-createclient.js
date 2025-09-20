const fs = require('fs');
const path = require('path');

// Files that need to be updated to use await createClient()
const filesToFix = [
  'src/app/api/users/create-profile/route.ts',
  'src/app/api/users/create-caregiver-profile/route.ts',
  'src/app/api/circles/create/route.ts',
  'src/app/api/circles/join/route.ts',
  'src/app/api/tasks/create/route.ts',
  'src/app/api/tasks/claim/route.ts',
  'src/app/api/tasks/update/route.ts',
  'src/app/api/tasks/delete/route.ts',
  'src/app/api/chemo/save/route.ts',
  'src/app/api/chemo/complete-cycle/route.ts',
  'src/app/api/chemo/delete/route.ts',
  'src/app/api/symptoms/save/route.ts',
  'src/app/api/mood/entries/route.ts',
  'src/app/api/patient/mood/route.ts',
  'src/app/api/patient/symptoms/route.ts',
  'src/app/api/patient-updates/get/route.ts',
  'src/app/api/patient-updates/create/route.ts',
  'src/app/api/notifications/bad-day/route.ts',
  'src/app/api/notifications/zelle-setup/route.ts',
  'src/app/api/email/send/route.ts',
  'src/app/api/email/process-notifications/route.ts',
  'src/app/api/dashboard/consolidated/route.ts',
  'src/app/api/dashboard/data/route.ts',
  'src/app/api/tasks/get/route.ts',
  'src/app/api/tasks/reminders/route.ts',
  'src/app/api/chemo/treatments/route.ts',
  'src/app/api/symptoms/entries/route.ts',
  'src/app/api/mood/entries/route.ts',
  'src/app/api/notifications/recent/route.ts',
  'src/app/api/circles/invite-code/route.ts',
  'src/app/api/circles/patient-info/route.ts',
  'src/app/api/users/patient-info/route.ts',
  'src/app/api/users/profile/route.ts',
  'src/app/api/users/ensure-profile/route.ts',
  'src/app/api/test/circles/route.ts',
  'src/app/api/test/users/route.ts',
  'src/app/api/test/env/route.ts'
];

function fixFile(filePath) {
  const fullPath = path.join(__dirname, filePath);
  
  if (!fs.existsSync(fullPath)) {
    console.log(`File not found: ${filePath}`);
    return;
  }

  let content = fs.readFileSync(fullPath, 'utf8');
  let modified = false;

  // Fix createClient() calls to await createClient()
  const createClientRegex = /const supabase = createClient\(\)/g;
  if (createClientRegex.test(content)) {
    content = content.replace(createClientRegex, 'const supabase = await createClient()');
    modified = true;
  }

  if (modified) {
    fs.writeFileSync(fullPath, content);
    console.log(`Fixed: ${filePath}`);
  } else {
    console.log(`No changes needed: ${filePath}`);
  }
}

// Apply fixes to all files
filesToFix.forEach(fixFile);

console.log('All createClient() calls fixed!');
