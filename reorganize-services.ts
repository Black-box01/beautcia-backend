import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { config } from 'dotenv';

// Load environment variables
config({ path: '.env' });

// Create a PostgreSQL connection pool
const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({ adapter });

async function reorganizeServices() {
  try {
    console.log('Starting service reorganization...\n');
    
    // Define the mapping of services to new categories
    const serviceCategoryMapping: Record<string, string> = {
      // Barbers category
      'Haircut (Men)': 'Barbers',
      'Beard Trimming': 'Barbers',
      'Shave Service': 'Barbers',
      'Beard Styling': 'Barbers',
      'Men\'s Haircut': 'Barbers',
      'Classic Haircut': 'Barbers',
      'Fade Haircut': 'Barbers',
      'Line Up': 'Barbers',
      'Hot Towel Shave': 'Barbers',
      
      // Dreadlocks category
      'Dreadlock Installation': 'Dreadlocks',
      'Dreadlock Maintenance': 'Dreadlocks',
      'Dreadlock Retwist': 'Dreadlocks',
      'Dreadlock Removal': 'Dreadlocks',
      'Dreadlock Styling': 'Dreadlocks',
      
      // Lash Extension category
      'Eyelash Extensions': 'Lash Extension',
      'Lash Lift': 'Lash Extension',
      'Lash Tint': 'Lash Extension',
      'Eyelash Curling': 'Lash Extension',
      
      // Microblading category
      'Eyebrow Microblading': 'Microblading',
      'Eyebrow Tattooing': 'Microblading',
      'Permanent Makeup': 'Microblading',
      
      // Brow Lamination category
      'Eyebrow Lamination': 'Brow Lamination',
      'Brow Tinting': 'Brow Lamination',
      'Brow Sculpting': 'Brow Lamination',
      
      // Manicure & Pedicure category
      'Manicure': 'Manicure & Pedicure',
      'Pedicure': 'Manicure & Pedicure',
      'Gel Manicure': 'Manicure & Pedicure',
      'Acrylic Nails': 'Manicure & Pedicure',
      'Nail Art': 'Manicure & Pedicure',
      'French Manicure': 'Manicure & Pedicure',
      
      // Hair Treatment category
      'Hair Spa': 'Hair Treatment',
      'Hair Coloring': 'Hair Treatment',
      'Hair Straightening': 'Hair Treatment',
      'Hair Rebonding': 'Hair Treatment',
      'Hair Perming': 'Hair Treatment',
      'Deep Conditioning': 'Hair Treatment',
      'Keratin Treatment': 'Hair Treatment',
      'Protein Treatment': 'Hair Treatment',
      
      // Scalp & Beard Care category
      'Scalp Treatment': 'Scalp & Beard Care',
      'Beard Oil Treatment': 'Scalp & Beard Care',
      'Beard Balm Application': 'Scalp & Beard Care',
      'Scalp Massage': 'Scalp & Beard Care',
      
      // Tattoo category
      'Tattoo Design': 'Tattoo',
      'Tattoo Removal': 'Tattoo',
      'Tattoo Touch-up': 'Tattoo',
      'Temporary Tattoo': 'Tattoo',
      
      // Henna category
      'Henna Design': 'Henna',
      'Bridal Henna': 'Henna',
      'Body Art Henna': 'Henna',
      
      // Piercing category
      'Ear Piercing': 'Piercing',
      'Nose Piercing': 'Piercing',
      'Belly Button Piercing': 'Piercing',
      'Industrial Piercing': 'Piercing',
      
      // Braids category
      'Box Braids': 'Braids',
      'Cornrows': 'Braids',
      'Ghana Braids': 'Braids',
      'Senegalese Twists': 'Braids',
      'Fulani Braids': 'Braids',
      
      // Gele Styling category
      'Gele Tying': 'Gele Styling',
      'Traditional Headwrap': 'Gele Styling',
      'Formal Gele Styling': 'Gele Styling',
      
      // Skincare Treatments category
      'Facial Treatment': 'Skincare Treatments',
      'Chemical Peel': 'Skincare Treatments',
      'Microdermabrasion': 'Skincare Treatments',
      'HydraFacial': 'Skincare Treatments',
      'LED Light Therapy': 'Skincare Treatments',
      
      // Teeth Scaling category
      'Professional Teeth Cleaning': 'Teeth Scaling',
      'Dental Scaling': 'Teeth Scaling',
      'Plaque Removal': 'Teeth Scaling',
      
      // Teeth Whitening category
      'Professional Teeth Whitening': 'Teeth Whitening',
      'Laser Teeth Whitening': 'Teeth Whitening',
      'Home Whitening Kit': 'Teeth Whitening',
      
      // Mental Health category
      'Stress Management': 'Mental Health',
      'Anxiety Counseling': 'Mental Health',
      'Wellness Coaching': 'Mental Health',
      'Meditation Session': 'Mental Health',
    };

    // Get all services
    const services = await prisma.service.findMany();
    
    console.log(`Found ${services.length} services to process.\n`);
    
    let updatedCount = 0;
    let skippedCount = 0;
    
    for (const service of services) {
      const serviceName = service.name.trim();
      const newCategory = serviceCategoryMapping[serviceName];
      
      if (newCategory) {
        // Update the service category
        await prisma.service.update({
          where: { id: service.id },
          data: { category: newCategory }
        });
        
        console.log(`✓ Updated "${serviceName}" from "${service.category}" to "${newCategory}"`);
        updatedCount++;
      } else {
        console.log(`- Skipped "${serviceName}" (category: ${service.category}) - no mapping found`);
        skippedCount++;
      }
    }
    
    console.log(`\n=== SUMMARY ===`);
    console.log(`Services updated: ${updatedCount}`);
    console.log(`Services skipped: ${skippedCount}`);
    console.log(`Total processed: ${services.length}`);
    
    // Show current categories after update
    const updatedServices = await prisma.service.findMany();
    const categories = [...new Set(updatedServices.map(s => s.category))];
    console.log(`\nCurrent categories (${categories.length}):`);
    categories.sort().forEach(cat => console.log(`- ${cat}`));
    
  } catch (error) {
    console.error('Error during service reorganization:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// Also create a function to show current service distribution
async function showCurrentDistribution() {
  try {
    const services = await prisma.service.findMany({
      include: {
        business: {
          select: { name: true }
        }
      }
    });
    
    console.log('=== CURRENT SERVICE DISTRIBUTION ===\n');
    
    // Group services by category
    const categoryGroups: Record<string, any[]> = {};
    services.forEach(service => {
      if (!categoryGroups[service.category]) {
        categoryGroups[service.category] = [];
      }
      categoryGroups[service.category].push(service);
    });
    
    // Display results
    Object.entries(categoryGroups)
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([category, servicesInCategory]) => {
        console.log(`${category} (${servicesInCategory.length} services):`);
        servicesInCategory.forEach(service => {
          console.log(`  - ${service.name} (${service.business.name})`);
        });
        console.log('');
      });
      
  } catch (error) {
    console.error('Error showing distribution:', error);
  } finally {
    await prisma.$disconnect();
  }
}

// Main execution
async function main() {
  const action = process.argv[2];
  
  if (action === 'show') {
    await showCurrentDistribution();
  } else if (action === 'reorganize') {
    await reorganizeServices();
  } else {
    console.log('Usage:');
    console.log('npm run reorganize-services show      # Show current service distribution');
    console.log('npm run reorganize-services reorganize # Reorganize services into new categories');
  }
}

main();