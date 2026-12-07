from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("documents", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="tenderdocument",
            name="is_public",
            field=models.BooleanField(db_index=True, default=False),
        ),
    ]