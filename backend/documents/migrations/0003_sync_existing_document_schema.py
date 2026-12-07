from django.db import migrations


def add_missing_document_columns(apps, schema_editor):
    model_fields = {
        "BidDocument": (
            "requirement",
            "extraction_result",
            "processing_error",
        ),
        "TenderDocument": ("extraction_result", "processing_error"),
    }

    with schema_editor.connection.cursor() as cursor:
        for model_name, field_names in model_fields.items():
            model = apps.get_model("documents", model_name)
            columns = {
                column.name
                for column in schema_editor.connection.introspection.get_table_description(
                    cursor,
                    model._meta.db_table,
                )
            }

            for field_name in field_names:
                field = model._meta.get_field(field_name)
                if field.column not in columns:
                    schema_editor.add_field(model, field)
                    columns.add(field.column)


class Migration(migrations.Migration):
    dependencies = [
        ("documents", "0002_tenderdocument_is_public"),
    ]

    operations = [
        migrations.RunPython(
            add_missing_document_columns,
            migrations.RunPython.noop,
        ),
    ]